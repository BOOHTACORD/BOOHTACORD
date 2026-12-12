"""Validate healthy bookends and expired sender traces after a real Tempo pause."""
import json
import re
import time
from urllib.error import HTTPError, URLError

from ..kick_graph import _attrs, _hex, _spans
from ..kick_readback import read_trace
from ..message_graph import check_graph
from ..message_retry.retry_graph import exact

TRACEPARENT = re.compile(r'00-([0-9a-f]{32})-([0-9a-f]{16})-01')


def controls(receipt):
    messages = receipt['messages']
    if not receipt['actor'] or not receipt['target'] or receipt['actor'] == receipt['target']:
        raise ValueError('distinct-principals')
    if len(messages) != 4 or len({item['id'] for item in messages}) != 4:
        raise ValueError('wrong-message-count')
    by_trace = {}
    for item in messages:
        parsed = TRACEPARENT.fullmatch(item['traceparent'])
        if not parsed or not int(parsed[1], 16) or not int(parsed[2], 16) or parsed[1] in by_trace:
            raise ValueError('invalid-traceparent')
        terminal = item['terminal']
        if (not terminal or terminal['trace'] != parsed[1] or terminal.get('name') != 'message.send'
                or terminal.get('outcome') != 'success' or not re.fullmatch('[0-9a-f]{16}', terminal['id'])):
            raise ValueError('missing-exact-relay-terminal')
        by_trace[parsed[1]] = item
    first, early, late, last = by_trace
    return {first: by_trace[first], last: by_trace[last]}, (early, late)


def check_control(receipt, item, doc, private):
    session = check_graph('text', dict(actor=receipt['actor'], receiver=receipt['target'],
                                       text=item['traceparent']), doc, private)
    _, _, values, stages = exact(doc, item['terminal'], receipt['actor'], 'message.send', 'success')
    if values.get('session.id') != session:
        raise ValueError('wrong-control-session')
    if not {'ack', 'render'} <= stages:
        raise ValueError('missing-control-render')


def observe_outage(receipt, item, private, lookup):
    key = item['traceparent'].split('-')[1]
    try:
        doc = lookup(key)
    except HTTPError as exc:
        if exc.code != 404:
            raise
        return 'absent'
    raw = json.dumps(doc)
    if any(secret in raw for secret in (*private.values(), receipt['target'])):
        raise RuntimeError('private-content-in-outage-trace')
    spans = list(_spans(doc))
    ids = {_hex(span['spanId']) for span in spans}
    if not spans or len(ids) != len(spans) or any(_hex(span['traceId']) != key for span in spans):
        raise ValueError('invalid-outage-span-set')
    if any(_attrs(span).get('user.id') not in (None, receipt['actor']) for span in spans):
        raise ValueError('foreign-outage-principal')
    try:
        check_control(receipt, item, doc, private)
    except ValueError as exc:
        if str(exc) not in ('missing-client', 'missing-server-edge', 'terminal', 'missing-control-render'):
            raise
        return 'partial'
    return 'complete'


def readback(receipt, markers, password):
    healthy, _ = controls(receipt)
    private = dict(enumerate((*markers, *(item['id'] for item in receipt['messages']))))

    def lookup(trace):
        return read_trace(trace, password)

    remaining = dict(healthy)
    deadline = time.monotonic() + 55
    failure = 'stored-controls-unavailable'
    while remaining and time.monotonic() < deadline:
        for trace, item in tuple(remaining.items()):
            try:
                check_control(receipt, item, lookup(trace), private)
            except URLError:
                failure = 'grafana-unavailable'
            except ValueError as exc:
                failure = str(exc) if re.fullmatch('[a-z-]+', str(exc)) else 'invalid-readback'
            else:
                del remaining[trace]
        if remaining:
            time.sleep(2)
    if remaining:
        raise RuntimeError(failure)
    outage = receipt['messages'][1:3]
    first_read = [observe_outage(receipt, item, private, lookup) for item in outage]
    time.sleep(8)
    second_read = [observe_outage(receipt, item, private, lookup) for item in outage]
    return [first if first == second else first + '-to-' + second
            for first, second in zip(first_read, second_read, strict=True)]
