"""Verify stored channel and DM traces without exposing payloads or identifiers."""
import json
import re
import time
from urllib.error import URLError

from .kick_graph import _attrs, _hex, _one, _spans
from .kick_readback import read_trace

ROUTES = {
    'text': ('POST /api/v1/channels/{channelID}/messages', 'app.message.sent'),
    'dm': ('POST /api/v1/direct-messages/{directMessageID}/messages', 'app.dm.message.sent'),
}


def check_graph(kind, receipt, doc, markers):
    raw = json.dumps(doc)
    if any(secret in raw for secret in (*markers.values(), receipt['receiver'])):
        raise RuntimeError('private content in message trace')
    trace_id, client_id = receipt[kind].split('-')[1:3]
    route, event = ROUTES[kind]
    spans = list(_spans(doc))
    if any(_hex(s['traceId']) != trace_id for s in spans):
        raise ValueError('foreign-trace')
    client = _one([s for s in spans if s['service'] == 'boohtacord-web'
                   and _hex(s['spanId']) == client_id and s['name'] == 'api.request'], 'missing-client')
    parent = client
    session = None
    for name in (route, 'message.send.server', 'message.store'):
        span = _one([s for s in spans if s['service'] == 'boohtacord-api' and s['name'] == name
                     and s.get('parentSpanId') == parent['spanId']], 'missing-server-edge')
        parent = span
        attrs = _attrs(span)
        if not session:
            session = attrs.get('session.id')
        if not session or attrs.get('session.id') != session or attrs.get('user.id') != receipt['actor']:
            raise ValueError('wrong-session')
        if name == route:
            if attrs.get('http.route') != route or attrs.get('http.response.status_code') != 201:
                raise ValueError('wrong-route-or-status')
            events = span.get('events', [])
            if sum(e['name'] == event for e in events) != 1:
                raise ValueError('missing-message-event')
            stages = [(_attrs(e).get('app.flow.stage'), _attrs(e).get('app.flow.outcome'))
                      for e in events if e['name'] == 'app.server.stage']
            if stages != [('commit', 'success'), ('dispatch', 'success')]:
                raise ValueError('missing-commit-or-dispatch')
        elif attrs.get('app.flow.outcome') != 'success' or attrs.get('app.provenance') != 'server_confirmed':
            raise ValueError('wrong-server-outcome')
        if name == 'message.store' and attrs.get('app.storage.result') != 'committed':
            raise ValueError('not-committed')
    return session


def check_login(key, doc, markers):
    route = 'POST /api/v1/auth/login'
    trace_id, parent = key.split('-')[1:3]
    if any(marker in json.dumps(doc) for marker in markers.values()):
        raise RuntimeError('private content in login trace')
    post = _one([s for s in _spans(doc) if s['name'] == route and s['service'] == 'boohtacord-api'
                 and _hex(s['traceId']) == trace_id and _hex(s.get('parentSpanId')) == parent], 'login-edge')
    if _attrs(post).get('http.response.status_code') != 204 or not any(
            e['name'] == 'app.auth.signed_in' for e in post.get('events', [])):
        raise ValueError('login-outcome')


def verify(receipt, markers, password):
    if not receipt['actor'] or not receipt['receiver'] or receipt['actor'] == receipt['receiver']:
        raise ValueError('distinct clients required')
    keys = [receipt[k] for k in ROUTES] + receipt['logins']
    if not all(re.fullmatch('00-[0-9a-f]{32}-[0-9a-f]{16}-01', key) for key in keys):
        raise ValueError('invalid traceparent')
    if len({key.split('-')[1] for key in keys}) != 4 or len(keys) != 4:
        raise ValueError('reused trace')
    deadline = time.monotonic() + 50
    failure = 'unavailable'
    while time.monotonic() < deadline:
        try:
            for key in receipt['logins']:
                check_login(key, read_trace(key.split('-')[1], password), markers)
            sessions = set()
            for kind in ROUTES:
                doc = read_trace(receipt[kind].split('-')[1], password)
                sessions.add(check_graph(kind, receipt, doc, markers))
            if len(sessions) != 1:
                raise RuntimeError('sender changed during delivery')
            return
        except URLError:
            failure = 'grafana-unavailable'
        except ValueError as exc:
            failure = str(exc) if re.fullmatch('[a-z-]+', str(exc)) else 'invalid-readback'
        time.sleep(2)
    raise RuntimeError(failure)
