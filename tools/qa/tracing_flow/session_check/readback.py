"""Read the exact failed Web session checks and recovered connection in Tempo."""
import json
import re
import time
from urllib.error import URLError

from ..kick_graph import _attrs, _hex, _one, _spans
from ..kick_readback import read_trace

FLOW = 'realtime.session_check'


def check_session_trace(item, doc, receiver, session, visit):
    spans = list(_spans(doc))
    if any(_hex(span['traceId']) != item['trace'] for span in spans):
        raise ValueError('foreign-trace')
    checks = [span for span in spans if span['name'] == FLOW and span['service'] == 'boohtacord-web']
    root = _one([span for span in checks if _hex(span['spanId']) == item['id']
                 and not span.get('parentSpanId')], 'missing-session-check')
    common = {
        'app.flow.name': FLOW, 'app.flow.id': item['flow'], 'app.visit.id': visit,
        'app.flow.attempt': 1, 'app.provenance': 'client_observed',
        'user.id': receiver, 'session.id': session,
    }
    if len(checks) != 3 or not all(
        all(_attrs(span).get(key) == value for key, value in common.items()) for span in checks
    ):
        raise ValueError('unexpected-session-check-records')
    terminal = {
        'app.flow.record': 'terminal', 'app.flow.stage': 'authorize',
        'app.flow.outcome': 'failed', 'app.flow.reason': 'session_check_inconclusive',
    }
    if any(_attrs(root).get(key) != value for key, value in terminal.items()):
        raise ValueError('wrong-session-check-terminal')
    for record, stage in [('start', 'intent'), ('checkpoint', 'authorize')]:
        _one([span for span in checks if span.get('parentSpanId') == root['spanId']
              and _attrs(span).get('app.flow.record') == record
              and _attrs(span).get('app.flow.stage') == stage], 'missing-session-check-stage')


def verify_checks(receipt, markers, password):
    items = receipt['sessionChecks']
    anchor = receipt['recovery']
    if not 1 <= len(items) <= 8 or len({item['trace'] for item in items}) != len(items):
        raise RuntimeError('invalid-session-check-count')
    trace_id, span_id = anchor['traceparent'].split('-')[1:3]
    for item in items:
        if (not re.fullmatch('[a-f0-9]{32}', item['trace']) or int(item['trace'], 16) == 0
                or not re.fullmatch('[a-f0-9]{16}', item['id']) or int(item['id'], 16) == 0
                or item['visit'] != anchor['visit'] or not item['flow'] or item['trace'] == trace_id):
            raise RuntimeError('invalid-session-check-anchor')
    cutoff = time.monotonic() + 50
    while time.monotonic() < cutoff:
        try:
            restored = _one([span for span in _spans(read_trace(trace_id, password))
                             if span['service'] == 'boohtacord-web' and span['name'] == 'realtime.reconnect'
                             and _hex(span['spanId']) == span_id], 'missing-reconnect')
            session = _attrs(restored).get('session.id')
            if not session:
                raise ValueError('missing-session')
            for item in items:
                document = read_trace(item['trace'], password)
                raw = json.dumps(document)
                if any(secret in raw for secret in (*markers, *receipt['sent'])):
                    raise RuntimeError('private-message-in-session-check')
                check_session_trace(item, document, receipt['receiver'], session, anchor['visit'])
            return len(items)
        except (URLError, ValueError):
            time.sleep(2)
    raise RuntimeError('session-check-readback-unavailable')
