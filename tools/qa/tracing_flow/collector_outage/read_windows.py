"""Observe exact Web export terminals during the pause and after recovery."""
import json
import re
import time
from urllib.error import HTTPError

from ..kick_graph import _attrs, _hex, _spans
from ..kick_readback import read_trace


def lookup_terminal(terminal, password, *, private=(), actor=None):
    trace = terminal['trace']
    try:
        doc = read_trace(trace, password)
    except HTTPError as exc:
        if exc.code != 404:
            raise
        return 'absent'
    if any(value in json.dumps(doc) for value in private):
        raise RuntimeError('private-content-in-outage-trace')
    exact = []
    for span in _spans(doc):
        if _hex(span['traceId']) != trace:
            raise RuntimeError('foreign-outage-trace')
        values = _attrs(span)
        if actor and values.get('user.id') not in (None, actor):
            raise RuntimeError('foreign-outage-user')
        if _hex(span['spanId']) != terminal['id']:
            continue
        if (span['name'] != 'message.send' or values.get('app.flow.record') != 'terminal'
                or values.get('app.flow.outcome') != 'success'
                or actor and values.get('user.id') != actor):
            raise RuntimeError('wrong-outage-terminal')
        exact.append(span)
    if not exact:
        return 'absent'
    if any(item != exact[0] for item in exact[1:]):
        raise RuntimeError('conflicting-outage-terminal-copies')
    return f'stored:{len(exact)}'



def verify_paused_window(path, *, password, paused):
    if path.stat().st_size > 4096:
        raise RuntimeError('browser-outage-witness-too-large')
    terminal = json.loads(path.read_text(encoding='utf-8'))
    failures = terminal.get('failures', [])
    if (not re.fullmatch('[a-f0-9]{32}', terminal.get('trace', ''))
            or not re.fullmatch('[a-f0-9]{16}', terminal.get('id', ''))
            or terminal.get('name') != 'message.send' or terminal.get('outcome') != 'success'
            or len(failures) != 3 or any(outcome not in (503, 'aborted') for outcome in failures)):
        raise RuntimeError('invalid-browser-outage-receipt')
    if lookup_terminal(terminal, password) != 'absent':
        raise RuntimeError('browser-terminal-stored-while-paused')
    paused.append(terminal)


def after_restoration(terminals, private, actor, receiver, password):
    def read():
        return [lookup_terminal(item, password, private=(*private.values(), receiver), actor=actor) for item in terminals]

    first = read()
    time.sleep(8)
    second = read()
    if any(a.startswith('stored:') and b == 'absent' for a, b in zip(first, second, strict=True)):
        raise RuntimeError('stored-outage-terminal-disappeared')
    return [a if a == b else a + '-to-' + b for a, b in zip(first, second, strict=True)]
