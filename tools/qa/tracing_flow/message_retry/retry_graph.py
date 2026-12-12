"""Verify the independently rendered sender and receiver records."""
import json
import re
import time
from urllib.error import URLError

from ..kick_graph import _attrs, _hex, _one, _spans
from ..kick_readback import read_trace

POST = 'POST /api/v1/channels/{channelID}/messages'
LOOKUP = 'GET /api/v1/channels/{channelID}/message-delivery/{clientMessageID}'
DIRECT_POST = 'POST /api/v1/direct-messages/{directMessageID}/messages'
DIRECT_LOOKUP = 'GET /api/v1/direct-messages/{directMessageID}/message-delivery/{clientMessageID}'


def exact(doc, key, actor, name, outcome):
    spans = list(_spans(doc))
    root = _one([span for span in spans if span['service'] == 'boohtacord-web' and span['name'] == name
                 and _hex(span['traceId']) == key['trace'] and _hex(span['spanId']) == key['id']], 'terminal')
    values = _attrs(root)
    if (root.get('parentSpanId') or values.get('user.id') != actor or
            values.get('app.flow.record') != 'terminal' or values.get('app.flow.outcome') != outcome):
        raise ValueError('bad-terminal')
    checkpoints = {_attrs(span).get('app.flow.stage') for span in spans
                   if span.get('parentSpanId') == root['spanId']
                   and _attrs(span).get('app.flow.record') == 'checkpoint'}
    return root, spans, values, checkpoints


def check_request(spans, parent, route, status, actor):
    _, trace, span_id, _ = parent.split('-')
    found = _one([span for span in spans if span['service'] == 'boohtacord-api' and span['name'] == route
                  and _hex(span['traceId']) == trace and _hex(span.get('parentSpanId')) == span_id], 'missing-http')
    values = _attrs(found)
    if values.get('http.response.status_code') != status or values.get('user.id') != actor:
        raise ValueError('bad-server-result')
    return found


def validate(receipt, lookup, marker, *, direct=False):
    r = receipt
    if not r['actor'] or not r['target'] or r['actor'] == r['target']:
        raise ValueError('distinct-principals')
    for key in ('initial', 'replay', 'rendered'):
        if not re.fullmatch('[0-9a-f]{32}', r[key]['trace']) or not re.fullmatch('[0-9a-f]{16}', r[key]['id']):
            raise ValueError('bad-exact-id')
    for key in ('first', 'recovery'):
        if not re.fullmatch('00-[0-9a-f]{32}-[0-9a-f]{16}-01', r[key]['traceparent']):
            raise ValueError('bad-http-parent')

    cause = r['cause']
    if not cause.get('reference'):
        raise ValueError('missing-causal-reference')

    routes = (DIRECT_POST, DIRECT_LOOKUP) if direct else (POST, LOOKUP)
    private = (marker, r['first']['clientId'], r['first']['messageId'], cause['reference'])
    if direct:
        conversation = r.get('directID', '')
        if not re.fullmatch('[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}', conversation):
            raise ValueError('bad-direct-conversation')
        private += (conversation,)

    def read(key, foreign):
        doc = lookup(r[key]['trace'])
        if any(secret in json.dumps(doc) for secret in (*private, foreign)):
            raise RuntimeError('private-content-in-trace')
        return doc

    _, first, before, attempted = exact(read('initial', r['target']), r['initial'], r['actor'], 'message.send', 'failed')
    check_request(first, r['first']['traceparent'], routes[0], 201, r['actor'])
    _, repeat, after, checkpoints = exact(read('replay', r['target']), r['replay'], r['actor'], 'message.send', 'success')
    check_request(repeat, r['recovery']['traceparent'], routes[1], 200, r['actor'])
    if 'request' not in attempted or before.get('app.flow.reason') != 'network':
        raise ValueError('wrong-confirmation-failure')
    if (not before.get('session.id') or before.get('session.id') != after.get('session.id')
            or not before.get('app.visit.id') or before.get('app.visit.id') != after.get('app.visit.id')
            or not before.get('app.flow.id') or before['app.flow.id'] != after.get('app.flow.id')
            or before.get('app.flow.attempt') != 1 or after.get('app.flow.attempt') != 2
            or not {'ack', 'render'} <= checkpoints):
        raise ValueError('unlinked-retry')
    root, _, receiver, rendered = exact(read('rendered', r['actor']), r['rendered'], r['target'], 'realtime.process', 'success')
    if (not receiver.get('session.id') or receiver.get('session.id') == before.get('session.id')
            or not {'refresh', 'render'} <= rendered):
        raise ValueError('missing-receiver-render')
    if not any(_hex(span['traceId']) == cause['trace_id'] and _hex(span['spanId']) == cause['span_id']
               and span['service'] == 'boohtacord-api' for span in first):
        raise ValueError('unmatched-server-cause')
    _one([link for link in root.get('links', []) if _hex(link['traceId']) == cause['trace_id']
          and _hex(link['spanId']) == cause['span_id']
          and _attrs(link).get('app.provenance') == 'server_confirmed'], 'missing-sanitized-link')


def verify(receipt, password, marker, *, direct=False):
    until = time.monotonic() + 55
    failure = 'readback-unavailable'
    while time.monotonic() < until:
        try:
            validate(receipt, lambda trace: read_trace(trace, password), marker, direct=direct)
            return
        except URLError:
            failure = 'grafana-unavailable'
        except ValueError as exc:
            failure = str(exc) if re.fullmatch('[a-z-]+', str(exc)) else 'invalid-readback'
        time.sleep(2)
    raise RuntimeError(failure)
