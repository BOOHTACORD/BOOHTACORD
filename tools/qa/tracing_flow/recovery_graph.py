"""Link a recovered browser socket to the completed API handshake in Tempo."""
import json
import re
import time
from urllib.error import URLError

from .kick_graph import _attrs, _hex, _one, _spans
from .kick_readback import read_trace


def check_graph(receipt, markers, doc):
    ws = receipt['recovery']
    trace_id, client_id = ws['traceparent'].split('-')[1:3]
    raw = json.dumps(doc)
    if any(secret in raw for secret in (*markers, *receipt['sent'], receipt['actor'])):
        raise RuntimeError('private message content in recovery')
    spans = list(_spans(doc))
    if any(_hex(s['traceId']) != trace_id for s in spans):
        raise ValueError('foreign-trace')
    client = _one([s for s in spans if s['name'] == 'realtime.reconnect' and s['service'] == 'boohtacord-web'
                   and _hex(s['spanId']) == client_id], 'missing-client')
    upgrade = _one([s for s in spans if s['name'] == 'GET /api/v1/realtime' and s['service'] == 'boohtacord-api'
                    and s.get('parentSpanId') == client['spanId']], 'missing-upgrade')
    ready = _one([s for s in spans if s['name'] == 'realtime.connect.ready' and s['service'] == 'boohtacord-api'
                  and s.get('parentSpanId') == upgrade['spanId']], 'missing-ready')
    if _attrs(upgrade).get('http.response.status_code') != 101:
        raise ValueError('upgrade-status')
    session = _attrs(ready).get('session.id')
    web = [s for s in spans if s['name'] == 'realtime.reconnect' and s['service'] == 'boohtacord-web']
    if len(web) != 3 or client.get('parentSpanId'):
        raise ValueError('unexpected-client-records')
    for record, stage in [('start', 'intent'), ('checkpoint', 'ready')]:
        _one([s for s in web if s.get('parentSpanId') == client['spanId']
              and _attrs(s).get('app.flow.record') == record and _attrs(s).get('app.flow.stage') == stage],
             'missing-client-stage')
    for span in [*web, upgrade, ready]:
        provenance = 'client_observed' if span['service'] == 'boohtacord-web' else 'server_confirmed'
        attrs = _attrs(span)
        if not session or attrs.get('session.id') != session or attrs.get('user.id') != receipt['receiver']:
            raise ValueError('wrong-principal')
        if not ws['flow'] or attrs.get('app.flow.id') != ws['flow'] or attrs.get('app.flow.name') != 'realtime.reconnect':
            raise ValueError('wrong-flow')
        if attrs.get('app.flow.attempt') != int(ws['attempt']) or attrs.get('app.provenance') != provenance:
            raise ValueError('wrong-attempt-or-source')
        if not ws['visit'] or attrs.get('app.visit.id') != ws['visit']:
            raise ValueError('wrong-visit')
        if span is not client and span is not ready:
            continue
        if any(attrs.get('app.flow.' + k) != v for k, v in
               [('stage', 'ready'), ('outcome', 'success'), ('record', 'terminal')]):
            raise ValueError('wrong-terminal')
    if _attrs(client).get('app.realtime.trigger') not in ('offline', 'socket_close', 'socket_error'):
        raise ValueError('unexpected-trigger')
    duration = _attrs(client).get('app.realtime.recovery.duration_ms')
    if type(duration) is not int or not 0 < duration <= 200000:
        raise ValueError('invalid-duration')
    return duration


def verify(receipt, markers, password):
    key = receipt['recovery']['traceparent']
    if not re.fullmatch('00-[0-9a-f]{32}-[0-9a-f]{16}-01', key):
        raise ValueError('invalid traceparent')
    deadline = time.monotonic() + 50
    failure = 'unavailable'
    while time.monotonic() < deadline:
        try:
            return check_graph(receipt, markers, read_trace(key.split('-')[1], password))
        except URLError:
            failure = 'grafana-unavailable'
        except ValueError as exc:
            failure = str(exc) if re.fullmatch('[a-z-]+', str(exc)) else 'invalid-readback'
        time.sleep(2)
    raise RuntimeError(failure)
