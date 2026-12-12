"""Run two concurrent channel sends from separate tabs on the owned QA stack."""
import hashlib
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
from .tabs_graph import entries, verify


def verify_rows(pair, markers, rows):
    by_id = {row['id']: row for row in rows}
    if len(rows) != len(pair) or len(by_id) != len(pair):
        raise ValueError('unexpected-message-count')
    for item, marker in zip(pair, markers, strict=True):
        expected = hashlib.sha256(marker.encode()).hexdigest()
        row = by_id.get(item['id'], {})
        if row.get('actor') != item['user'] or row.get('digest') != expected:
            raise ValueError('invalid-message-row')

def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(2)]
    browser = subprocess.run(
        ['node', str(Path(__file__).with_suffix('.mjs'))],
        env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
        input=json.dumps(dict(password=stack.password, markers=markers)),
        capture_output=True, encoding='utf-8', timeout=200,
    )
    if browser.returncode:
        stage = browser.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser-failure')
    try:
        receipt = json.loads(browser.stdout)
    except ValueError:
        raise RuntimeError('invalid-browser-receipt') from None
    pair, _ = entries(receipt)
    rows = [json.loads(line) for line in sql(stack, ROWS).splitlines()]
    verify_rows(pair, markers, rows)
    print('Chromium and PostgreSQL: same sign-in, two committed sends, both messages rendered in both tabs', flush=True)
    verify(receipt, markers, stack.password)
    print('Grafana: shared session, distinct visits and flows with independent commit and dispatch', flush=True)


if __name__ == '__main__':
    run_stack(exercise)
