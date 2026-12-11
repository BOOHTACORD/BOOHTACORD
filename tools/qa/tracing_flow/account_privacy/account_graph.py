"""Read three exact traces without printing principal or message identifiers."""
import json
import re
import time
from urllib.error import URLError

from ..kick_graph import _attrs, _hex, _one, _spans
from ..kick_readback import read_trace
from ..message_graph import ROUTES, check_graph


def visit(span):
    value = _attrs(span).get('app.visit.id')
    if not value:
        raise ValueError('missing-visit')
    return value


def check_trace(entry, doc, markers, foreign, held):
    trace, client_id = entry['key'].split('-')[1:3]
    if any(secret in json.dumps(doc) for secret in (*markers, foreign)):
        raise RuntimeError('private-content-in-trace')
    spans = list(_spans(doc))
    if any(_hex(item['traceId']) != trace for item in spans):
        raise ValueError('foreign-trace')
    anchors = [item for item in spans if item['service'] == 'boohtacord-api'
               and item['name'] == ROUTES['text'][0] and _hex(item.get('parentSpanId')) == client_id]
    server = _one(anchors, 'missing-backend')
    if _attrs(server).get('http.response.status_code') != 201:
        raise ValueError('message-request-failed')
    expected_visit = visit(server)
    for item in spans:
        attrs = _attrs(item)
        if attrs.get('user.id') != entry['user'] or attrs.get('session.id') != entry['session']:
            raise ValueError('wrong-principal')
        if visit(item) != expected_visit:
            raise ValueError('wrong-visit')
    if held:
        if any(item['service'] != 'boohtacord-api' for item in spans):
            raise RuntimeError('held-browser-span-exported')
        store = _one([item for item in spans if item['name'] == 'message.store'], 'missing-store')
        if _attrs(store).get('app.storage.result') != 'committed':
            raise ValueError('missing-commit')
    else:
        check_graph('text', {'actor': entry['user'], 'receiver': foreign, 'text': entry['key']},
                    doc, dict(enumerate(markers)))
    return expected_visit


def verify(receipt, markers, password):
    first, held, second = [receipt[key] for key in ('first', 'held', 'second')]
    if (first['user'] != held['user'] or first['user'] == second['user']
            or first['session'] != held['session'] or first['session'] == second['session']):
        raise ValueError('wrong-account-switch')
    entries = (first, held, second)
    if not all(re.fullmatch('00-[0-9a-f]{32}-[0-9a-f]{16}-01', item['key']) for item in entries):
        raise ValueError('invalid-traceparent')
    keys = [item['key'].split('-')[1] for item in entries]
    if len(set(keys)) != 3:
        raise ValueError('duplicate-trace')
    deadline = time.monotonic() + 55
    failure = 'missing-trace'
    while time.monotonic() < deadline:
        try:
            visits = [check_trace(item, read_trace(key, password), markers,
                                  first['user'] if index == 2 else second['user'], index == 1)
                      for index, (item, key) in enumerate(zip(entries, keys, strict=True))]
            if visits[0] != visits[1] or visits[0] == visits[2]:
                raise ValueError('invalid-visit-switch')
            return
        except URLError:
            failure = 'grafana-unavailable'
        except ValueError as exc:
            failure = str(exc) if re.fullmatch('[a-z-]+', str(exc)) else 'invalid-readback'
        time.sleep(2)
    raise RuntimeError(failure)
