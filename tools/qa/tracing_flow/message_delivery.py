"""Two real clients and two unique canaries, never written to QA logs."""
import hashlib
import json
import os
import re
import secrets
import subprocess
from pathlib import Path

from tools.qa.client_lifecycle.stack import ready
from .authenticated_kick import ORIGIN, run_stack
from .kick_readback import GRAFANA, sql
from .message_graph import verify
from .message_privacy.probe import MessageStack, inspect_delivery

ROWS = """SELECT json_build_object('kind', 'text', 'actor', author_id, 'id', id,
 'digest', encode(sha256(convert_to(body,'UTF8')), 'hex')) FROM messages WHERE kind='USER'
 UNION ALL SELECT json_build_object('kind', 'dm', 'actor', author_id, 'id', m.id,
 'receiver', CASE WHEN d.participant_one_id=m.author_id THEN d.participant_two_id
 ELSE d.participant_one_id END, 'digest', encode(sha256(convert_to(m.body,'UTF8')), 'hex'))
 FROM direct_message_messages m JOIN direct_messages d ON m.direct_message_id=d.id"""


def verify_rows(rows, receipt, markers):
    if len(rows) != 2 or {row['kind'] for row in rows} != {'text', 'dm'}:
        raise ValueError('unexpected message count')
    for row in rows:
        kind = row['kind']
        digest = hashlib.sha256(markers[kind].encode()).hexdigest()
        if row['actor'] != receipt['actor'] or row['digest'] != digest or row['id'] != receipt[kind + 'ID']:
            raise ValueError('stored message mismatch')
        if kind == 'dm' and row['receiver'] != receipt['receiver']:
            raise ValueError('unexpected recipient')


def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = {kind: secrets.token_hex(18) for kind in ('text', 'dm')}
    script = Path(__file__).with_suffix('.mjs')
    proc = subprocess.run(['node', str(script)], env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
                          input=json.dumps(dict(markers, password=stack.password)), capture_output=True,
                          encoding='utf-8', timeout=200)
    if proc.returncode:
        stage = proc.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser failed')
    receipt = json.loads(proc.stdout)
    print('Chromium: channel and direct message delivered', flush=True)
    rows = [json.loads(line) for line in sql(stack, ROWS).splitlines()]
    verify_rows(rows, receipt, markers)
    print('PostgreSQL: two matching messages, sender and DM recipient verified', flush=True)
    private = {**markers, **{key: receipt[key] for key in ('textID', 'dmID', 'threadID', 'channelID')}}
    verify(receipt, private, stack.password)
    print('Grafana: two login requests and both message graphs verified', flush=True)
    inspect_delivery(stack, receipt, private)
    print('Privacy: API logs and Collector metric samples checked', flush=True)


if __name__ == '__main__':
    run_stack(exercise, stack_type=MessageStack)
