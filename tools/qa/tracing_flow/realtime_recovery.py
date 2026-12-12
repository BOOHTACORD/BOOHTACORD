"""Verify recovery of a browser that missed a message on a real WebSocket."""
import argparse
import hashlib
import json
import os
import re
import secrets
import subprocess
from pathlib import Path

from tools.qa.client_lifecycle.services import LABEL, output
from tools.qa.client_lifecycle.stack import ready
from .authenticated_kick import ORIGIN, run_stack
from .kick_readback import GRAFANA, sql
from .recovery_graph import verify

ROWS = """SELECT json_build_object('actor',author_id,'id',id,
 'digest',encode(sha256(convert_to(body,'UTF8')), 'hex'))
 FROM messages WHERE kind='USER' ORDER BY created_at"""


def verify_messages(receipt, markers, rows):
    if not receipt['actor'] or not receipt['receiver'] or receipt['actor'] == receipt['receiver']:
        raise ValueError('distinct clients required')
    if len(rows) != 3 or len(set(receipt['sent'])) != 3 or len(set(markers)) != 3:
        raise ValueError('unexpected message count')
    for row, identifier, marker in zip(rows, receipt['sent'], markers, strict=True):
        if row['actor'] != receipt['actor'] or row['id'] != identifier:
            raise ValueError('message identity mismatch')
        if row['digest'] != hashlib.sha256(marker.encode()).hexdigest():
            raise ValueError('message digest mismatch')


def stop_collector(stack):
    name = stack.owner + '-collector'
    if ('container', name) not in stack.resources:
        raise RuntimeError('collector not in this fixture')
    identifier = output('docker', 'inspect', '-f', '{{.Id}}', name)
    owner = output('docker', 'inspect', '-f', '{{index .Config.Labels "' + LABEL + '"}}', identifier)
    if owner != stack.owner or not re.fullmatch('[a-f0-9]{64}', identifier):
        raise RuntimeError('collector owner mismatch')
    output('docker', 'stop', '-t', '5', identifier)
    if output('docker', 'inspect', '-f', '{{.State.Running}}', identifier) != 'false':
        raise RuntimeError('collector still running')


def browser_journey(stack, markers, outage=False, *, unsampled=False):
    proc = subprocess.run(['node', str(Path(__file__).with_suffix('.mjs'))],
                          env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
                          input=json.dumps(dict(password=stack.password, markers=markers, outage=outage, unsampled=unsampled)),
                          capture_output=True, encoding='utf-8', timeout=200)
    if proc.returncode:
        stage = proc.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser failed')
    return json.loads(proc.stdout)


def exercise(stack, outage):
    ready(GRAFANA + '/api/health')
    if outage:
        stop_collector(stack)
    markers = [secrets.token_hex(18) for _ in range(3)]
    receipt = browser_journey(stack, markers, outage)
    print('Chromium: baseline, missed message replay and live delivery passed', flush=True)
    verify_messages(receipt, markers, [json.loads(line) for line in sql(stack, ROWS).splitlines()])
    print('PostgreSQL: three matching committed messages', flush=True)
    if outage:
        print('Collector stopped: matching recovery batch received HTTP 503, core delivery intact', flush=True)
        return
    duration = verify(receipt, markers, stack.password)
    print(f'Grafana: client and server ready verified, recovery {duration} ms', flush=True)
    if os.environ.get('QA_SESSION_CHECK_WITNESS') == '1':
        from .session_check.readback import verify_checks
        count = verify_checks(receipt, markers, stack.password)
        print(f'Grafana: {count} failed session checks and recovered connection on same session', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--collector-down', action='store_true')
    args = parser.parse_args()
    run_stack(lambda stack: exercise(stack, args.collector_down))
