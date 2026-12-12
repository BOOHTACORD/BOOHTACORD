"""Read the dropped recovery batch and subsequent export health separately."""
import json
import re
import time
from urllib.error import URLError

from ..kick_graph import _attrs, _hex, _one, _spans
from ..kick_readback import read_trace


def check_recovery(receipt, doc):
    key, parent = receipt['recovery']['traceparent'].split('-')[1:3]
    spans = list(_spans(doc))
    if any(_hex(span['traceId']) != key for span in spans):
        raise ValueError('wrong-recovery-trace')
    if any(span['service'] == 'boohtacord-web' for span in spans):
        raise ValueError('limited-browser-batch-was-exported')
    upgrade = _one([span for span in spans if span['service'] == 'boohtacord-api'
                    and span['name'] == 'GET /api/v1/realtime'
                    and _hex(span.get('parentSpanId')) == parent], 'missing-upgrade')
    ready = _one([span for span in spans if span['service'] == 'boohtacord-api'
                  and span['name'] == 'realtime.connect.ready'
                  and span.get('parentSpanId') == upgrade['spanId']], 'missing-ready')
    if (_attrs(upgrade).get('http.response.status_code') != 101
            or _attrs(ready).get('app.flow.outcome') != 'success'):
        raise ValueError('invalid-server-recovery')
    return _attrs(ready).get('session.id')


def check_health(key, doc, receipt, session):
    span = _one([span for span in _spans(doc) if span['service'] == 'boohtacord-web'
                 and span['name'] == 'telemetry.export.health' and _hex(span['traceId']) == key['trace']
                 and _hex(span['spanId']) == key['spanId']], 'missing-health')
    attrs = _attrs(span)
    if not session or attrs.get('session.id') != session or attrs.get('app.visit.id') != receipt['recovery']['visit']:
        raise ValueError('wrong-health-owner')
    queued, retried, dropped = [attrs.get('app.export.' + field) for field in ('queued', 'retried', 'dropped')]
    if (any(type(value) is not int for value in (queued, retried, dropped))
            or not 0 <= queued <= 128 or retried < 2 or dropped < 1):
        raise ValueError('incomplete-export-health')
    return {'queued': queued, 'retried': retried, 'dropped': dropped}


def verify(receipt, password, markers):
    recovery = receipt['recovery']['traceparent']
    if not re.fullmatch('00-[0-9a-f]{32}-[0-9a-f]{16}-01', recovery):
        raise ValueError('invalid-recovery')
    keys = receipt['rateLimit']['health']
    if not 0 < len(keys) <= 32:
        raise ValueError('invalid-health-count')

    def read(trace):
        doc = read_trace(trace, password)
        raw = json.dumps(doc)
        if any(secret in raw for secret in (*markers, *receipt['sent'], receipt['actor'])):
            raise RuntimeError('private-data-in-trace')
        return doc

    deadline = time.monotonic() + 55
    while time.monotonic() < deadline:
        try:
            session = check_recovery(receipt, read(recovery.split('-')[1]))
            for key in keys:
                try:
                    return check_health(key, read(key['trace']), receipt, session)
                except (URLError, ValueError):
                    continue
        except URLError:
            pass
        time.sleep(2)
    raise RuntimeError('export-health-unavailable')
