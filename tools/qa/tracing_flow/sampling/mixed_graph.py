"""Validate wire sampling and exact stored sender graphs for the 50% profile."""
import re
import time
from functools import reduce
from operator import xor
from urllib.error import HTTPError, URLError

from ..kick_readback import read_trace
from ..message_graph import check_graph
from ..message_retry.retry_graph import exact

TRACEPARENT = re.compile(r'00-([0-9a-f]{32})-([0-9a-f]{16})-(0[01])')
UUID = re.compile(r'[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}')


def sampled_at_half(trace_id):
    # The locked Web SDK 2.11 uses the XOR of four words and a strict bound.
    combined = reduce(xor, (int(trace_id[i:i + 8], 16) for i in range(0, 32, 8)), 0)
    return combined < 0x7FFFFFFF


def partition(receipt):
    messages = receipt['messages']
    if not receipt['actor'] or not receipt['target'] or receipt['actor'] == receipt['target']:
        raise ValueError('distinct-principals')
    if not 12 <= len(messages) <= 32:
        raise ValueError('invalid-message-count')
    sampled, unsampled = {}, set()
    traces, ids = set(), set()
    for message in messages:
        match = TRACEPARENT.fullmatch(message['traceparent'])
        if not match or int(match[1], 16) == 0 or int(match[2], 16) == 0:
            raise ValueError('invalid-traceparent')
        identifier = message['id']
        trace, flag = match[1], match[3]
        if not UUID.fullmatch(identifier) or identifier in ids or trace in traces:
            raise ValueError('duplicate-or-invalid-identity')
        traces.add(trace)
        ids.add(identifier)
        accepted = sampled_at_half(trace)
        if accepted != (flag == '01'):
            raise ValueError('wrong-wire-decision')
        terminal = message['terminal']
        if accepted:
            if not terminal or terminal['trace'] != trace or not re.fullmatch('[0-9a-f]{16}', terminal['id']):
                raise ValueError('missing-exact-relay-terminal')
            sampled[trace] = message
        else:
            if terminal is not None:
                raise ValueError('unexpected-relay-terminal')
            unsampled.add(trace)
    if len(sampled) < 6 or len(unsampled) < 6:
        raise ValueError('insufficient-mixed-sample')
    return sampled, sorted(unsampled)


def check_sample(receipt, message, doc, private):
    session = check_graph('text', dict(actor=receipt['actor'], receiver=receipt['target'],
                                       text=message['traceparent']), doc, private)
    _, _, values, stages = exact(doc, message['terminal'], receipt['actor'], 'message.send', 'success')
    if values.get('session.id') != session or not {'ack', 'render'} <= stages:
        raise ValueError('unlinked-sender-render')


def require_absent(keys, lookup):
    for key in keys:
        try:
            lookup(key)
        except HTTPError as exc:
            if exc.code != 404:
                raise
        else:
            raise ValueError('unsampled-trace-stored')


def readback(receipt, markers, password):
    sampled, unsampled = partition(receipt)
    private = dict(enumerate((*markers, *(item['id'] for item in receipt['messages']))))

    def lookup(trace):
        return read_trace(trace, password)

    remaining = dict(sampled)
    deadline = time.monotonic() + 55
    failure = 'stored-sample-unavailable'
    while remaining and time.monotonic() < deadline:
        for trace, message in tuple(remaining.items()):
            if time.monotonic() >= deadline:
                break
            try:
                check_sample(receipt, message, lookup(trace), private)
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
    require_absent(unsampled, lookup)
    time.sleep(8)
    require_absent(unsampled, lookup)
    return len(sampled), len(unsampled)
