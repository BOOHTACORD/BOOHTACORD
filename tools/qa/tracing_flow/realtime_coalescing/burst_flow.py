"""Exercise two real message hints delivered together to one receiver."""
import json
import os
import re
import secrets
import subprocess
from pathlib import Path

from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import ORIGIN, run_stack
from ..kick_readback import GRAFANA, sql
from ..realtime_recovery import ROWS
from ..two_tabs.tabs_flow import verify_rows
from .burst_graph import verify


def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(2)]
    child = subprocess.run(
        ['node', str(Path(__file__).with_suffix('.mjs'))],
        input=json.dumps(dict(password=stack.password, markers=markers)),
        env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
        capture_output=True, encoding='utf-8', timeout=200,
    )
    if child.returncode:
        stage = child.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser-failure')
    try:
        receipt = json.loads(child.stdout)
    except ValueError:
        raise RuntimeError('invalid-browser-receipt') from None
    pair = [dict(id=item['id'], user=receipt['actor']) for item in receipt['sent']]
    rows = [json.loads(line) for line in sql(stack, ROWS).splitlines()]
    verify_rows(pair, markers, rows)
    print('Chromium and PostgreSQL: two committed messages, both rendered exactly once after the burst', flush=True)
    verify(receipt, markers, stack.password)
    print('Grafana: one receiver terminal with two original server-confirmed API links', flush=True)


if __name__ == '__main__':
    run_stack(exercise)
