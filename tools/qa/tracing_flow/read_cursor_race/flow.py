"""Verify the deleted-message cursor race through Chromium, PostgreSQL and Grafana."""
import json
import os
import re
import secrets
import subprocess
import tempfile
from pathlib import Path

from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import ORIGIN, run_stack
from ..kick_readback import GRAFANA
from ..tempo_outage.tempo_control import wait_for_marker
from .database import checked_uuid, require_checkpoint
from .graph import verify_attempts

FIELDS = ('channel', 'reader', 'baseline', 'deleted')


def checkpoint(stack, path):
    if path.stat().st_size > 4096:
        raise RuntimeError('oversized-cursor-checkpoint')
    witness = json.loads(path.read_text(encoding='ascii'))
    require_checkpoint(stack, witness['reader'], witness['channel'], witness['deleted'], witness['baseline'])
    return {name: witness[name] for name in FIELDS}


def complete_deletion_checkpoint(stack, sync, child):
    barrier = sync / 'after404.json'
    wait_for_marker(barrier, 110, child)
    witness = checkpoint(stack, barrier)
    (sync / 'db-verified').touch(exist_ok=False)
    print('PostgreSQL: actual 404 preserved the previous cursor after the real message delete', flush=True)
    return witness


def browser_journey(stack, markers, sync, *, checkpoints=complete_deletion_checkpoint, fault=False):
    script = Path(__file__).with_name('browser.mjs')
    env = dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1', QA_CURSOR_SYNC=str(sync),
               QA_CURSOR_FAULT='1' if fault else '0')
    with tempfile.TemporaryFile() as child_input:
        child_input.write(json.dumps(dict(password=stack.password, markers=markers)).encode('utf-8'))
        child_input.seek(0)
        with subprocess.Popen(['node', str(script)], stdin=child_input, env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding='utf-8') as child:
            fixture_error = None
            try:
                witness = checkpoints(stack, sync, child)
            except RuntimeError as error:
                fixture_error = error
            finally:
                try:
                    stdout, stderr = child.communicate(timeout=105)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.communicate()
                    raise RuntimeError('cursor-browser-timeout') from None
    if child.returncode and (fixture_error is None or str(fixture_error) == 'chromium runner exited'):
        stage = stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z0-9-]{1,60}', stage) else 'cursor-browser-failure')
    if fixture_error is not None:
        raise fixture_error
    if len(stdout) > 4096:
        raise RuntimeError('oversized-cursor-receipt')
    receipt = json.loads(stdout)
    if {name: receipt[name] for name in witness} != witness:
        raise RuntimeError('changed-cursor-checkpoint')
    return receipt


def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(3)]
    with tempfile.TemporaryDirectory(dir=stack.work) as directory:
        receipt = browser_journey(stack, markers, Path(directory))
    channel, reader, writer, baseline, deleted, newer = map(checked_uuid, (
        receipt['channel'], receipt['reader'], receipt['writer'], receipt['baseline'],
        receipt['deleted'], receipt['newer']))
    if reader == writer or len({baseline, deleted, newer}) != 3:
        raise RuntimeError('invalid-cursor-participants-or-messages')
    require_checkpoint(stack, reader, channel, deleted, newer)
    print('Chromium and PostgreSQL: actual 200 -> deleted candidate 404 -> 200; cursor preserved at 404', flush=True)
    attempts = [(item['traceparent'], item['status']) for item in receipt['attempts']]
    verify_attempts(attempts, reader, (*markers, channel, writer, baseline, deleted, newer), stack.password)
    print('Grafana: exact route/status linkage and one bounded unavailable event only on the 404', flush=True)


if __name__ == '__main__':
    run_stack(exercise, web_env={'VITE_TRACE_SAMPLE_RATIO': '1', 'VITE_TELEMETRY_ENABLED': 'true'})
