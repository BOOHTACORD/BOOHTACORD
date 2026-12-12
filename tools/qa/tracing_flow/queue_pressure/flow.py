"""Exercise Web chat while the pinned Collector queue reaches its configured limit."""
import json
import secrets
import tempfile
import time
from functools import partial
from pathlib import Path
from urllib.error import URLError

from tools.qa.client_lifecycle.services import ports_available
from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import TraceStack, run_stack
from ..kick_readback import GRAFANA, read_trace, sql
from ..realtime_recovery import ROWS
from ..tempo_outage.expiry_flow import browser_journey
from ..tempo_outage.expiry_graph import check_control, controls
from ..two_tabs.tabs_flow import verify_rows
from .window import exercise_pressure, initialize_counter



class QueueStack(TraceStack):
    def container(self, role, image, *args, **opts):
        if role == 'collector':
            args = ('--publish', '127.0.0.1:25118:4318', '--publish', '127.0.0.1:25188:8888', *args)
        super().container(role, image, *args, **opts)


def recovered(receipt, markers, password):
    healthy, _ = controls(receipt)
    private = dict(enumerate((*markers, *(item['id'] for item in receipt['messages']))))
    pending = dict(healthy)
    deadline = time.monotonic() + 55
    while pending and time.monotonic() < deadline:
        for key, item in tuple(pending.items()):
            try:
                check_control(receipt, item, read_trace(key, password), private)
            except (URLError, ValueError):
                continue
            del pending[key]
        if pending:
            time.sleep(2)
    if pending:
        raise RuntimeError('healthy-trace-bookends-unavailable')


def exercise(stack):
    ready(GRAFANA + '/api/health')
    initialize_counter(stack)
    markers = [secrets.token_hex(18) for _ in range(4)]
    readings = {}
    outage = partial(exercise_pressure, readings=readings)
    with tempfile.TemporaryDirectory(dir=stack.work) as directory:
        receipt, _ = browser_journey(stack, markers, Path(directory), outage=outage)
    pair = [dict(id=item['id'], user=receipt['actor']) for item in receipt['messages']]
    verify_rows(pair, markers, [json.loads(line) for line in sql(stack, ROWS).splitlines()])
    print('Chromium and PostgreSQL: four committed messages, one render per participant', flush=True)
    before, during = readings['before'], readings['during_send']
    print(f'Collector: queue {during.size}/{during.capacity} at browser delivery; '
          f'failed spans increased by {during.failed_spans - before.failed_spans}; '
          f'{readings["batches"]} bounded batches', flush=True)
    recovered(receipt, markers, stack.password)
    print('Grafana: exact healthy bookends before and after queue saturation', flush=True)


if __name__ == '__main__':
    ports_available((25118, 25188))
    run_stack(exercise, stack_type=QueueStack,
              web_env={'VITE_TRACE_SAMPLE_RATIO': '1', 'VITE_TELEMETRY_ENABLED': 'true'})
