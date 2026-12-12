"""Verify actual Web delivery and bounded export failures during Collector downtime."""
import json
import secrets
import tempfile
import time
from functools import partial
from pathlib import Path
from urllib.error import HTTPError

from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import run_stack
from ..kick_readback import GRAFANA, read_trace, sql
from ..realtime_recovery import ROWS
from ..tempo_outage.expiry_flow import browser_journey
from ..tempo_outage.expiry_graph import check_control, controls
from ..two_tabs.tabs_flow import verify_rows
from .control import during_collector_outage
from .read_windows import after_restoration, verify_paused_window


def verify_restoration(receipt, markers, password, paused):
    healthy, lost = controls(receipt)
    private = dict(enumerate((*markers, *(item['id'] for item in receipt['messages']))))
    pending = dict(healthy)
    deadline = time.monotonic() + 55
    while pending and time.monotonic() < deadline:
        for trace, item in tuple(pending.items()):
            try:
                check_control(receipt, item, read_trace(trace, password), private)
            except HTTPError as exc:
                if exc.code != 404:
                    raise
            except ValueError as exc:
                if str(exc) not in ('missing-client', 'missing-server-edge', 'terminal', 'missing-control-render'):
                    raise
            else:
                del pending[trace]
        if pending:
            time.sleep(2)
    if pending:
        raise RuntimeError('exact-healthy-traces-unavailable')

    terminals = [item['terminal'] for item in receipt['messages'][1:3]]
    if [terminal['trace'] for terminal in terminals] != list(lost) or terminals != paused:
        raise RuntimeError('browser-terminal-witness-changed')
    return after_restoration(terminals, private, receipt['actor'], receipt['target'], password)



def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(4)]
    paused = []
    read_window = partial(verify_paused_window, password=stack.password, paused=paused)
    outage = partial(during_collector_outage, read_window=read_window)
    with tempfile.TemporaryDirectory(dir=stack.work) as directory:
        receipt, duration = browser_journey(stack, markers, Path(directory), outage=outage,
                                            mode='collector')
    pair = [dict(id=item['id'], user=receipt['actor']) for item in receipt['messages']]
    verify_rows(pair, markers, [json.loads(line) for line in sql(stack, ROWS).splitlines()])
    print(f'Chromium and PostgreSQL: four committed messages across a {duration:.1f} s owned Collector pause', flush=True)
    print('Web export attempts: ' + ', '.join(str(item['failures']) for item in paused), flush=True)
    windows = verify_restoration(receipt, markers, stack.password, paused)
    print(f'Grafana: exact healthy bookends; failed browser terminals absent while paused, after restore={windows}', flush=True)


if __name__ == '__main__':
    run_stack(exercise, web_env={'VITE_TRACE_SAMPLE_RATIO': '1', 'VITE_TELEMETRY_ENABLED': 'true'})
