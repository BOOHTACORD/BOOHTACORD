"""Confirm Web deafen acknowledgement, remote UI state and stored trace."""
import json
import os
import re
import subprocess
import time
from pathlib import Path
from urllib.error import URLError

from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import ORIGIN, run_stack
from ..kick_graph import _attrs, _hex, _one, _spans
from ..kick_readback import GRAFANA, read_trace
from ..read_cursor_race.database import checked_uuid

TRACEPARENT = re.compile(r'00-([a-f0-9]{32})-([a-f0-9]{16})-01')
ROUTE = 'PUT /api/v1/voice/leases/{leaseID}/deafen/v1'
EVENT = 'app.voice.deafen.updated'


def check_trace(doc, trace_id, client_id, actor):
    spans = list(_spans(doc))
    if any(_hex(s['traceId']) != trace_id for s in spans):
        raise RuntimeError('foreign-deafen-trace')
    client = _one([s for s in spans if s['name'] == 'api.request'
                   and s['service'] == 'boohtacord-web' and _hex(s['spanId']) == client_id],
                  'deafen-client-span-missing')
    api = _one([s for s in spans if s['name'] == ROUTE and s['service'] == 'boohtacord-api'
                and s.get('parentSpanId') == client['spanId']], 'deafen-api-span-missing')
    values = _attrs(api)
    expected = {
        'actor': values.get('user.id') == actor,
        'session': bool(values.get('session.id')),
        'route': values.get('http.route') == ROUTE,
        'server-status': values.get('http.response.status_code') == 204,
        # Standalone api.request is legacy; the relay strips browser HTTP fields.
        'legacy-client-metadata': 'http.response.status_code' not in _attrs(client),
    }
    mismatches = [name for name, present in expected.items() if not present]
    if mismatches:
        raise RuntimeError('deafen-attribution-mismatch:' + ','.join(mismatches))
    events = [event for event in api.get('events', ()) if event['name'].startswith(EVENT)]
    if len(events) != 1 or events[0]['name'] != EVENT or events[0].get('attributes'):
        raise RuntimeError('deafen-event-mismatch')
    return values['session.id']


def verify_attempts(attempts, actor, password):
    if (len(attempts) != 2 or [item['status'] for item in attempts] != [204, 204]
            or attempts[0]['enabled'] is not True or attempts[1]['enabled'] is not False):
        raise RuntimeError('deafen-browser-witness-mismatch')
    keys = [TRACEPARENT.fullmatch(item['traceparent']) for item in attempts]
    if (any(not key or any(not int(part, 16) for part in key.groups()) for key in keys)
            or keys[0][1] == keys[1][1]):
        raise RuntimeError('invalid-deafen-traceparents')
    deadline = time.monotonic() + 55
    while time.monotonic() < deadline:
        try:
            sessions = {check_trace(read_trace(key[1], password), key[1], key[2], actor)
                        for key in keys}
            if len(sessions) != 1:
                raise RuntimeError('different-deafen-sessions')
            return
        except (URLError, ValueError):
            time.sleep(2)
    raise RuntimeError('deafen-traces-unavailable')


def exercise(stack):
    ready(GRAFANA + '/api/health')
    proc = subprocess.run(
        ['node', str(Path(__file__).with_name('browser.mjs'))],
        env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
        input=json.dumps({'password': stack.password}),
        capture_output=True, encoding='utf-8', timeout=170,
    )
    if proc.returncode:
        stage = proc.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,60}', stage) else 'browser-failure')
    receipt = json.loads(proc.stdout)
    print('Chromium: own and remote deafen state appeared and cleared on the same live connection', flush=True)
    verify_attempts(receipt['attempts'], checked_uuid(receipt['actor']), stack.password)
    print('Grafana: two exact browser-to-API traces, each with one bounded success event', flush=True)


if __name__ == '__main__':
    run_stack(exercise, web_env={'VITE_TRACE_SAMPLE_RATIO': '1', 'VITE_TELEMETRY_ENABLED': 'true'})
