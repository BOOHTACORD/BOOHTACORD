"""Run a bounded HTTP 429 and chat recovery scenario on the owned stack."""
import json
import os
import re
import secrets
import subprocess
from pathlib import Path

from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import ORIGIN, run_stack
from ..kick_readback import GRAFANA, sql
from ..realtime_recovery import ROWS, verify_messages
from .health_graph import verify

BROWSER = Path(__file__).resolve().parents[1] / 'realtime_recovery.mjs'


def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(3)]
    proc = subprocess.run(['node', str(BROWSER)],
                          env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
                          input=json.dumps(dict(password=stack.password, markers=markers, telemetryLimit=True)),
                          capture_output=True, encoding='utf-8', timeout=225)
    if proc.returncode:
        stage = proc.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z0-9-]{1,40}', stage) else 'browser-failed')
    receipt = json.loads(proc.stdout)
    verify_messages(receipt, markers, [json.loads(line) for line in sql(stack, ROWS).splitlines()])
    limit = receipt['rateLimit']
    if limit['attempts'] != 3 or len(limit['intervals']) != 2 or not all(1800 <= x <= 5500 for x in limit['intervals']):
        raise RuntimeError('invalid-retry-proof')
    intervals = ', '.join(str(round(x)) for x in limit['intervals'])
    print('Chromium and PostgreSQL: exact replay and live delivery with trace exports rate-limited', flush=True)
    print(f'HTTP 429: three identical browser export attempts, intervals {intervals} ms', flush=True)
    health = verify(receipt, stack.password, markers)
    print(f'Grafana: API recovery and post-window export health, {health}', flush=True)


if __name__ == '__main__':
    run_stack(exercise)
