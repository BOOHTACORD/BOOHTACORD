"""Client-only partial recovery graph: exactly three web spans, no server or foreign records."""
import json

from ..kick_graph import _TRACEPARENT, _attrs, _hex, _one, _spans

_MAX_RECOVERY_MS = 200000


def verify_client_only(receipt, markers, doc):
    ws = receipt['recovery']
    match = _TRACEPARENT.fullmatch(str(ws.get('traceparent') or ''))
    if not match:
        raise ValueError('invalid-traceparent')
    trace_id, root_id = match.group(1).lower(), match.group(2).lower()
    raw = json.dumps(doc)
    if any(secret in raw for secret in (*markers, receipt['actor'], *receipt['sent'])):
        raise RuntimeError('private message content in client graph')
    spans = list(_spans(doc))
    if any(_hex(s.get('traceId')) != trace_id for s in spans):
        raise ValueError('foreign-trace')
    if any(s['service'] != 'boohtacord-web' or s.get('name') != 'realtime.reconnect' for s in spans):
        raise ValueError('unexpected-span-set')
    if len(spans) < 3:
        raise ValueError('incomplete-client-trace')
    if len(spans) != 3 or len({_hex(span['spanId']) for span in spans}) != 3:
        raise ValueError('unexpected-span-count')
    root = _one([s for s in spans if not s.get('parentSpanId')], 'missing-root')
    if _hex(root.get('spanId')) != root_id:
        raise ValueError('wrong-root')
    root_attrs = _attrs(root)
    if (root_attrs.get('app.flow.record'), root_attrs.get('app.flow.stage'),
            root_attrs.get('app.flow.outcome')) != ('terminal', 'ready', 'success'):
        raise ValueError('wrong-terminal')
    for record, stage in [('start', 'intent'), ('checkpoint', 'ready')]:
        _one([s for s in spans if s is not root and _hex(s.get('parentSpanId')) == root_id
              and _attrs(s).get('app.flow.record') == record and _attrs(s).get('app.flow.stage') == stage],
             'missing-client-stage')
    user = receipt['receiver']
    if not user or not ws['visit'] or not ws['flow']:
        raise ValueError('missing-flow-identity')
    for span in spans:
        attrs = _attrs(span)
        if attrs.get('user.id') != user:
            raise ValueError('wrong-principal')
        if (attrs.get('app.visit.id') != ws['visit'] or attrs.get('app.flow.id') != ws['flow']
                or attrs.get('app.flow.name') != 'realtime.reconnect'):
            raise ValueError('wrong-visit-or-flow')
        expected_outcome = 'success' if span is root else 'unknown'
        if (attrs.get('app.flow.attempt') != int(ws['attempt'])
                or attrs.get('app.provenance') != 'client_observed'
                or attrs.get('app.flow.outcome') != expected_outcome):
            raise ValueError('wrong-attempt-or-source')
    session = _attrs(spans[0]).get('session.id')
    if not session or any(_attrs(s).get('session.id') != session for s in spans[1:]):
        raise ValueError('wrong-session')
    if root_attrs.get('app.realtime.trigger') not in ('offline', 'socket_close', 'socket_error'):
        raise ValueError('unexpected-trigger')
    duration = root_attrs.get('app.realtime.recovery.duration_ms')
    if type(duration) is not int or not 0 < duration <= _MAX_RECOVERY_MS:
        raise ValueError('invalid-duration')
    return duration