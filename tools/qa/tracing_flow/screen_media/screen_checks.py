"""Validate voice admission and presentation spans against actual browser identities."""
from ..kick_graph import _attrs, _hex, _one, _spans

JOIN = 'voice.join'
RECONNECT = 'voice.reconnect'
START = 'screen.share.start'
VIEW = 'screen.view'
VIEW_TIMEOUT = 'screen.view.timeout'
STOP = 'screen.share.stop'
STAGES = {RECONNECT: ('ready', {'ready'}), JOIN: ('ready', {'lease', 'credential', 'connect', 'ready'}),
          START: ('publish', {'publish'}), VIEW: ('first_frame', {'select', 'subscribe', 'track', 'decoded', 'first_frame'}),
          STOP: ('intent', set())}
ROUTES = [('POST /api/v1/voice/channels/{channelID}/leases', 'lease', 201),
          ('POST /api/v1/voice/leases/{leaseID}/credential', 'credential', 200)]


def identity(span):
    attrs = _attrs(span)
    return tuple(attrs.get(k) for k in ('user.id', 'session.id', 'app.visit.id', 'app.media.session.id'))


def terminal(doc, name, user, outcome='success'):
    spans = list(_spans(doc))
    web = [s for s in spans if s['name'] == name and s['service'] == 'boohtacord-web']
    root = _one([s for s in web if _attrs(s).get('app.flow.record') == 'terminal'
                 and _attrs(s).get('app.flow.outcome') == outcome and identity(s)[0] == user], 'terminal')
    attrs = _attrs(root)
    stage, required = STAGES[name]
    if name == VIEW and outcome == 'timeout':
        required = {'select', 'subscribe', 'first_frame'}
    if root.get('parentSpanId') or attrs.get('app.flow.stage') != stage or not all(identity(root)):
        raise ValueError('bad-root')
    if not attrs.get('app.flow.id') or not attrs.get('app.flow.attempt'):
        raise ValueError('missing-flow')
    for span in spans:
        values = _attrs(span)
        if identity(span) != identity(root) or span['traceId'] != root['traceId']:
            raise ValueError('identity-or-trace')
        if any(values.get(k) != attrs[k] for k in ('app.flow.id', 'app.flow.attempt', 'app.flow.name')):
            raise ValueError('flow-mismatch')
        expected = 'client_observed' if span['service'] == 'boohtacord-web' else 'server_confirmed'
        if values.get('app.provenance') != expected or values.get('app.flow.name') != name:
            raise ValueError('source-or-name')
    children = [_attrs(s) for s in web if s.get('parentSpanId') == root['spanId']]
    if sum(a.get('app.flow.record') == 'start' for a in children) != 1:
        raise ValueError('missing-start')
    if not required.issubset({a.get('app.flow.stage') for a in children if a.get('app.flow.record') == 'checkpoint'}):
        raise ValueError('missing-stage')
    if outcome == 'timeout' and (attrs.get('app.flow.reason') != 'deadline' or
                                 any(a.get('app.flow.stage') == 'decoded' for a in children)):
        raise ValueError('bad-first-frame-timeout')
    return root


def join(doc, requests, user):
    root = terminal(doc, JOIN, user)
    attrs = _attrs(root)
    spans = list(_spans(doc))
    for req, (route, stage, status) in zip(requests, ROUTES, strict=True):
        trace, sid = req['traceparent'].split('-')[1:3]
        if (trace != _hex(root['traceId']) or req['flow'] != attrs['app.flow.id']
                or req['visit'] != attrs['app.visit.id'] or int(req['attempt']) != attrs['app.flow.attempt']
                or req['media'] != identity(root)[3] or req['status'] != status):
            raise ValueError('request-mismatch')
        parent = root
        for name, service in [('api.request', 'boohtacord-web'), (route, 'boohtacord-api'),
                              (f'voice.{stage}.server', 'boohtacord-api')]:
            span = _one([s for s in spans if s['name'] == name and s['service'] == service
                         and s.get('parentSpanId') == parent['spanId']
                         and (name != 'api.request' or _hex(s['spanId']) == sid)], 'join-edge')
            values = _attrs(span)
            if name in ('api.request', route):
                if values.get('http.response.status_code') != status:
                    raise ValueError('http-status')
            elif values.get('app.flow.outcome') != 'success' or values.get('app.flow.stage') != stage:
                raise ValueError('server-outcome')
            parent = span
    return root
