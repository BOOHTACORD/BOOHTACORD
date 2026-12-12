"""Verify same-document account isolation on the owned browser and telemetry stack."""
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
from .account_graph import verify


def check_messages(receipt, markers, rows):
    entries = [receipt[name] for name in ('first', 'held', 'second')]
    if len(rows) != len(entries) or len({row['id'] for row in rows}) != len(rows):
        raise ValueError('unexpected-message-count')
    by_id = {row['id']: row for row in rows}
    for entry, marker in zip(entries, markers, strict=True):
        row = by_id.get(entry['id'], {})
        if row.get('actor') != entry['user'] or row.get('digest') != hashlib.sha256(marker.encode()).hexdigest():
            raise ValueError('bad-message-receipt')


def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(3)]
    proc = subprocess.run(['node', str(Path(__file__).with_suffix('.mjs'))],
                          env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
                          input=json.dumps(dict(password=stack.password, markers=markers)),
                          capture_output=True, encoding='utf-8', timeout=200)
    if proc.returncode:
        stage = proc.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser-failure')
    receipt = json.loads(proc.stdout)
    check_messages(receipt, markers, [json.loads(line) for line in sql(stack, ROWS).splitlines()])
    print(f"Chromium: held export cancelled in {round(receipt['abortMs'])} ms, same-document login and no replay", flush=True)
    print('PostgreSQL: all messages committed to the correct principals', flush=True)
    verify(receipt, markers, stack.password)
    print('Grafana: paired controls, server-only held trace, distinct session and visit', flush=True)


if __name__ == '__main__':
    run_stack(exercise)
