"""Verify the read cursor UI and trace through a scoped PostgreSQL write fault."""
import json
import secrets
import tempfile
from pathlib import Path

from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import run_stack
from ..kick_readback import GRAFANA
from ..read_cursor_race.database import checked_uuid
from ..read_cursor_race.flow import browser_journey
from ..read_cursor_race.graph import verify_attempts
from ..tempo_outage.tempo_control import wait_for_marker
from .database import denied_write, require_healthy_candidate

FIELDS = ('channel', 'reader', 'baseline', 'target')


def witness(path):
    if path.stat().st_size > 4096:
        raise RuntimeError('oversized-db-fault-checkpoint')
    parsed = json.loads(path.read_text(encoding='ascii'))
    return {name: checked_uuid(parsed[name]) for name in FIELDS}


def checkpoints(stack, sync, child):
    before_path = sync / 'beforeFault.json'
    wait_for_marker(before_path, 95, child)
    before = witness(before_path)
    require_healthy_candidate(stack, before, before['baseline'])
    with denied_write(stack, before):
        (sync / 'fault-ready').touch(exist_ok=False)
        after_path = sync / 'after500.json'
        wait_for_marker(after_path, 35, child)
        if witness(after_path) != before:
            raise RuntimeError('different-db-fault-candidate')
        require_healthy_candidate(stack, before, before['baseline'])
        print('PostgreSQL: actual 500 preserved the cursor during one selected database write fault', flush=True)
    (sync / 'db-verified').touch(exist_ok=False)
    return before


def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(3)]
    with tempfile.TemporaryDirectory(dir=stack.work) as directory:
        receipt = browser_journey(stack, markers, Path(directory), checkpoints=checkpoints, fault=True)
    channel, reader, writer, baseline, target, newer = map(checked_uuid, (
        receipt['channel'], receipt['reader'], receipt['writer'], receipt['baseline'],
        receipt['target'], receipt['newer']))
    if reader == writer or len({baseline, target, newer}) != 3:
        raise RuntimeError('invalid-db-fault-participants-or-messages')
    require_healthy_candidate(stack, receipt, newer)
    print('Chromium and PostgreSQL: actual 200 -> scoped write fault 500 -> 200', flush=True)
    attempts = [(item['traceparent'], item['status']) for item in receipt['attempts']]
    verify_attempts(attempts, reader, (*markers, channel, writer, baseline, target, newer), stack.password,
                    failure_status=500)
    print('Grafana: exact route/status linkage; dependency 500 carries no unavailable-404 event', flush=True)


if __name__ == '__main__':
    run_stack(exercise, web_env={'VITE_TRACE_SAMPLE_RATIO': '1', 'VITE_TELEMETRY_ENABLED': 'true'})
