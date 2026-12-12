"""Validate one stored receiver flow linked to two independently committed messages."""
import json
import re
import time
from urllib.error import URLError

from ..kick_graph import _attrs, _hex, _one, _spans
from ..kick_readback import read_trace
from ..message_graph import check_graph
from ..message_retry.retry_graph import exact

TRACEPARENT = re.compile(r'00-([0-9a-f]{32})-[0-9a-f]{16}-01')


def validate(receipt, markers, lookup):
    actor, target = receipt['actor'], receipt['target']
    entries = receipt['sent']
    if not actor or not target or actor == target or len(entries) != 2:
        raise ValueError('distinct-principals-and-sends')
    expected = {item['id']: (item['traceId'], item['spanId']) for item in receipt['messages']}
    if len(receipt['messages']) != 2 or set(expected) != {item['id'] for item in entries}:
        raise ValueError('wrong-message-identities')
    if len({trace for trace, _ in expected.values()}) != 2:
        raise ValueError('reused-cause')
    private = dict(enumerate((*markers, *expected)))
    senders = set()
    for entry in entries:
        match = TRACEPARENT.fullmatch(entry['traceparent'])
        if not match or match[1] != expected[entry['id']][0]:
            raise ValueError('wrong-cause-trace')
        doc = lookup(match[1])
        senders.add(check_graph('text', dict(actor=actor, receiver=target, text=entry['traceparent']), doc, private))
        check_cause(doc, expected[entry['id']])
    if len(senders) != 1:
        raise ValueError('wrong-sender-session')

    key = receipt['rendered']
    if not re.fullmatch('[0-9a-f]{32}', key['trace']) or not re.fullmatch('[0-9a-f]{16}', key['id']):
        raise ValueError('invalid-receiver-key')
    doc = lookup(key['trace'])
    if any(secret in json.dumps(doc) for secret in (*private.values(), actor)):
        raise RuntimeError('private-content-in-receiver-trace')
    root, _, receiver, stages = exact(doc, key, target, 'realtime.process', 'success')
    if not receiver.get('session.id') or receiver['session.id'] in senders or not {'refresh', 'render'} <= stages:
        raise ValueError('missing-distinct-render')
    links = root.get('links', [])
    if len(links) != 2 or {(_hex(link['traceId']), _hex(link['spanId'])) for link in links} != set(expected.values()):
        raise ValueError('wrong-two-cause-links')
    for link in links:
        attrs = _attrs(link)
        if attrs.get('app.provenance') != 'server_confirmed' or 'app.causal.ref' in attrs:
            raise ValueError('unverified-or-unsanitized-link')


def check_cause(doc, expected):
    _one([span for span in _spans(doc) if span['service'] == 'boohtacord-api'
          and (_hex(span['traceId']), _hex(span['spanId'])) == expected], 'missing-server-cause')


def verify(receipt, markers, password):
    end = time.monotonic() + 55
    failure = 'readback-unavailable'
    while time.monotonic() < end:
        try:
            validate(receipt, markers, lambda key: read_trace(key, password))
            return
        except URLError:
            failure = 'grafana-unavailable'
        except ValueError as exc:
            failure = str(exc) if re.fullmatch('[a-z-]+', str(exc)) else 'invalid-readback'
        time.sleep(2)
    raise RuntimeError(failure)
