"""Validate two exact message graphs from one authenticated browser session."""
import re
import time
from urllib.error import URLError

from ..kick_graph import _attrs, _spans
from ..kick_readback import read_trace
from ..message_graph import check_graph

DIAGNOSTIC = re.compile(r'[0-9a-f]{32}')
TRACEPARENT = re.compile(r'00-([0-9a-f]{32})-[0-9a-f]{16}-01')


def entries(receipt):
    first, second = receipt['first'], receipt['second']
    if not first['user'] or first['user'] != second['user']:
        raise ValueError('different-users')
    if not DIAGNOSTIC.fullmatch(first['session']) or first['session'] != second['session']:
        raise ValueError('different-sessions')
    if not first['id'] or not second['id'] or first['id'] == second['id']:
        raise ValueError('invalid-message-identities')
    keys = [TRACEPARENT.fullmatch(item['key']) for item in (first, second)]
    if not all(keys) or keys[0][1] == keys[1][1]:
        raise ValueError('invalid-trace-identities')
    return (first, second), (keys[0][1], keys[1][1])


def scope(entry, doc, markers, message_ids):
    secrets = dict(enumerate((*markers, *message_ids)))
    if check_graph('text', dict(actor=entry['user'], receiver=secrets[0],
                                text=entry['key']), doc, secrets) != entry['session']:
        raise ValueError('wrong-session')
    identities = set()
    for span in _spans(doc):
        attrs = _attrs(span)
        if attrs.get('session.id') != entry['session'] or attrs.get('user.id') != entry['user']:
            raise ValueError('wrong-span-owner')
        visit, flow = attrs.get('app.visit.id', ''), attrs.get('app.flow.id', '')
        if not DIAGNOSTIC.fullmatch(visit) or not DIAGNOSTIC.fullmatch(flow):
            raise ValueError('missing-action-scope')
        identities.add((visit, flow))
    if len(identities) != 1:
        raise ValueError('mixed-action-scope')
    return identities.pop()


def check_scopes(receipt, docs, markers):
    pair, _ = entries(receipt)
    ids = tuple(item['id'] for item in pair)
    first, second = [scope(item, doc, markers, ids) for item, doc in zip(pair, docs, strict=True)]
    if first[0] == second[0] or first[1] == second[1]:
        raise ValueError('cross-tab-scope-reuse')


def verify(receipt, markers, password):
    _, keys = entries(receipt)
    deadline = time.monotonic() + 55
    failure = 'missing-trace'
    while time.monotonic() < deadline:
        try:
            check_scopes(receipt, [read_trace(key, password) for key in keys], markers)
            return
        except URLError:
            failure = 'grafana-unavailable'
        except ValueError as exc:
            failure = str(exc) if re.fullmatch('[a-z-]+', str(exc)) else 'invalid-readback'
        time.sleep(2)
    raise RuntimeError(failure)
