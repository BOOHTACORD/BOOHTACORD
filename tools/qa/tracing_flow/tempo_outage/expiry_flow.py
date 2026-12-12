"""Exercise chat while a real, fixture-owned Tempo outage expires exports."""
import json
import os
import re
import secrets
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.error import URLError

from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import ORIGIN, run_stack
from ..kick_readback import GRAFANA, read_trace, sql
from ..realtime_recovery import ROWS
from ..two_tabs.tabs_flow import verify_rows
from .expiry_control import during_tempo_expiry
from .expiry_graph import TRACEPARENT, check_control, readback
from .tempo_control import wait_for_marker


def verify_before_pause(stack, markers, sync, child):
    path = sync / 'cut'
    wait_for_marker(path, 85, child)
    if path.stat().st_size > 4096:
        raise RuntimeError('invalid-control-witness')
    witness = json.loads(path.read_text(encoding='ascii'))
    first = witness['first']
    parsed = TRACEPARENT.fullmatch(first['traceparent'])
    if not parsed:
        raise RuntimeError('invalid-control-witness')
    private = dict(enumerate((*markers, first['id'])))
    deadline = time.monotonic() + 28
    while time.monotonic() < deadline:
        try:
            check_control(witness, first, read_trace(parsed[1], stack.password), private)
            return
        except (URLError, ValueError):
            if child.poll() is not None:
                break
            time.sleep(2)
    raise RuntimeError('pre-outage-trace-not-stored')

def browser_journey(stack, markers, sync, *, outage=during_tempo_expiry, mode='tempo'):
    script = Path(__file__).with_suffix('.mjs')
    env = dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1', QA_TEMPO_EXPIRY_SYNC=str(sync), QA_OUTAGE_MODE=mode)
    with tempfile.TemporaryFile() as child_input:
        child_input.write(json.dumps(dict(password=stack.password, markers=markers)).encode('utf-8'))
        child_input.seek(0)
        with subprocess.Popen(['node', str(script)], stdin=child_input, env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding='utf-8') as child:
            fixture_error = None
            try:
                verify_before_pause(stack, markers, sync, child)
                duration = outage(stack, sync, child)
            except RuntimeError as error:
                fixture_error = error
            finally:
                try:
                    stdout, stderr = child.communicate(timeout=150)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.communicate()
                    raise RuntimeError('browser-timeout') from None
    if child.returncode and (fixture_error is None or str(fixture_error) == 'chromium runner exited'):
        stage = stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser-failure') from fixture_error
    if fixture_error is not None:
        raise fixture_error
    try:
        return json.loads(stdout), duration
    except ValueError:
        raise RuntimeError('invalid-browser-receipt') from None


def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(4)]
    with tempfile.TemporaryDirectory(dir=stack.work) as directory:
        receipt, duration = browser_journey(stack, markers, Path(directory))
    pair = [dict(id=item['id'], user=receipt['actor']) for item in receipt['messages']]
    rows = [json.loads(line) for line in sql(stack, ROWS).splitlines()]
    verify_rows(pair, markers, rows)
    print(f'Chromium and PostgreSQL: four committed messages across a {duration:.1f} s owned Tempo pause', flush=True)
    print('Collector: two distinct retry-expiry windows after browser HTTP 202', flush=True)
    early, late = readback(receipt, markers, stack.password)
    print(f'Grafana: exact healthy bookends; outage sender graphs early={early}, late={late}', flush=True)


if __name__ == '__main__':
    run_stack(exercise, web_env={'VITE_TRACE_SAMPLE_RATIO': '1', 'VITE_TELEMETRY_ENABLED': 'true'})
