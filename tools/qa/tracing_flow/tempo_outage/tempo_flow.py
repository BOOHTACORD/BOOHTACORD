"""Exercise chat replay while the owned Tempo process cannot receive traces."""
import json
import os
import re
import secrets
import subprocess
import tempfile
from pathlib import Path

from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import ORIGIN, run_stack
from ..kick_readback import GRAFANA, sql
from ..realtime_recovery import ROWS, verify_messages
from ..recovery_graph import verify
from .tempo_control import during_tempo_outage

BROWSER = Path(__file__).resolve().parents[1] / 'realtime_recovery.mjs'


def browser_journey(stack, markers, sync):
    env = dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1', QA_TEMPO_SYNC=str(sync))
    with tempfile.TemporaryFile() as child_input:
        child_input.write(json.dumps(dict(password=stack.password, markers=markers, outage=False)).encode())
        child_input.seek(0)
        with subprocess.Popen(['node', str(BROWSER)], stdin=child_input, env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding='utf-8') as browser:
            try:
                during_tempo_outage(stack, sync, browser)
            finally:
                # The browser has its own deadlines and closes its contexts on a missing acknowledgment.
                try:
                    stdout, stderr = browser.communicate(timeout=150)
                except subprocess.TimeoutExpired:
                    browser.kill()
                    browser.communicate()
                    raise RuntimeError('browser-timeout') from None
    if browser.returncode:
        stage = stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser-failed')
    return json.loads(stdout)


def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(3)]
    with tempfile.TemporaryDirectory(dir=stack.work) as directory:
        receipt = browser_journey(stack, markers, Path(directory))
    verify_messages(receipt, markers, [json.loads(line) for line in sql(stack, ROWS).splitlines()])
    print('Chromium and PostgreSQL: live delivery and exact replay during Tempo pause', flush=True)
    print('Collector: matching browser batch HTTP 202 and Tempo exporter retry during pause', flush=True)
    duration = verify(receipt, markers, stack.password)
    print(f'Grafana: original trace and matching ready operations after unpause, recovery {duration} ms', flush=True)


if __name__ == '__main__':
    run_stack(exercise)
