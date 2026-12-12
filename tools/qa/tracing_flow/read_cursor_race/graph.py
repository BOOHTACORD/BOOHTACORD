"""Read the exact taken and rejected read-cursor attempts through Grafana."""
import json
import re
import time
from urllib.error import HTTPError

from ..kick_graph import _attrs, _hex, _one, _spans
from ..kick_readback import read_trace

PARENT = re.compile(r'00-([a-f0-9]{32})-([a-f0-9]{16})-01')
ROUTE = 'PUT /api/v1/channels/{channelID}/read-cursor'
UNAVAILABLE = 'app.channel.read_cursor.unavailable'


def check_attempt(key, status, reader, private, data):
    matched = PARENT.fullmatch(key)
    if not matched or not int(matched[1], 16) or not int(matched[2], 16):
        raise RuntimeError('invalid-browser-traceparent')
    trace, client_id = matched.groups()
    raw = json.dumps(data)
    if any(secret in raw for secret in private):
        raise RuntimeError('private-read-cursor-content')
    spans = list(_spans(data))
    if any(_hex(span['traceId']) != trace for span in spans):
        raise RuntimeError('foreign-read-cursor-trace')
    client = _one([span for span in spans if span['service'] == 'boohtacord-web'
                   and span['name'] == 'api.request' and _hex(span['spanId']) == client_id],
                  'cursor-client-unavailable')
    api = _one([span for span in spans if span['service'] == 'boohtacord-api' and span['name'] == ROUTE
                and span.get('parentSpanId') == client['spanId']], 'cursor-api-edge-unavailable')
    attributes = _attrs(api)
    if (attributes.get('http.route') != ROUTE or attributes.get('http.response.status_code') != status
            or attributes.get('user.id') != reader or not attributes.get('session.id')):
        raise RuntimeError('wrong-read-cursor-attribution')
    events = [event for event in api.get('events', ()) if event['name'] == UNAVAILABLE]
    if len(events) != int(status == 404):
        raise RuntimeError('wrong-read-cursor-unavailable-event')
    if any(event.get('attributes') for event in events):
        raise RuntimeError('unbounded-read-cursor-event-attributes')
    return attributes['session.id']


def verify_attempts(attempts, reader, private, password, *, failure_status=404):
    if [status for _, status in attempts] != [200, failure_status, 200]:
        raise RuntimeError('wrong-read-cursor-witness-statuses')
    matched = [PARENT.fullmatch(key) for key, _ in attempts]
    if any(item is None for item in matched) or len({item[1] for item in matched}) != 3:
        raise RuntimeError('missing-or-reused-read-cursor-traces')
    pending = dict(attempts)
    sessions = set()
    missing = {}
    deadline = time.monotonic() + 55
    while pending and time.monotonic() < deadline:
        for key, status in tuple(pending.items()):
            try:
                doc = read_trace(key.split('-')[1], password)
                session = check_attempt(key, status, reader, private, doc)
            except HTTPError as exc:
                if exc.code != 404:
                    raise
                missing[key] = 'trace'
            except ValueError as exc:
                if str(exc) not in ('cursor-client-unavailable', 'cursor-api-edge-unavailable'):
                    raise
                missing[key] = 'client' if str(exc).startswith('cursor-client') else 'api'
            else:
                sessions.add(session)
                del pending[key]
        if pending:
            time.sleep(2)
    if pending:
        evidence = ','.join(f'{status}-{missing.get(key, "unknown")}' for key, status in pending.items())
        raise RuntimeError('read-cursor-graph-unavailable-' + evidence)
    if len(sessions) != 1:
        raise RuntimeError('read-cursor-session-changed')
