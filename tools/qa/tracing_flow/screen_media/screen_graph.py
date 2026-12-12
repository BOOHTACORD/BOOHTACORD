"""Read the exact browser terminals from the owned Grafana Tempo proxy."""
import json
import re
import time
from urllib.error import URLError

from ..kick_graph import _attrs, _hex
from ..kick_readback import read_trace
from .screen_checks import JOIN, RECONNECT, START, STOP, VIEW, VIEW_TIMEOUT, identity, join, terminal


def validate(receipt, lookup):
    users = receipt['users']
    if len(set(users)) != 2 or len(users) != 2 or not all(users):
        raise ValueError('distinct-users')
    owners = []
    traces = set()
    viewer = (JOIN, VIEW, RECONNECT) if 'recovered' in receipt else (JOIN, VIEW)
    first_frame = 'firstFrameRetry' in receipt
    if first_frame:
        viewer = (*viewer, VIEW_TIMEOUT)
    view_attempts = {}
    for i, operations in enumerate(((JOIN, START, STOP), viewer)):
        for name in operations:
            key = receipt['terminals'][i][name]
            if not re.fullmatch('[a-f0-9]{32}', key['trace']) or not re.fullmatch('[a-f0-9]{16}', key['id']):
                raise ValueError('bad-identifier')
            if key['trace'] in traces:
                raise ValueError('reused-trace')
            traces.add(key['trace'])
            doc = lookup(key['trace'])
            if users[1-i] in json.dumps(doc):
                raise RuntimeError('foreign account in trace')
            if name == JOIN:
                root = join(doc, receipt['joins'][i], users[i])
                lease = receipt['joins'][i][0]['lease']
                if not re.fullmatch('[a-f0-9]{32}', lease) or lease == identity(root)[3]:
                    raise ValueError('bad-lease')
                owners.append((*identity(root)[:3], lease))
            else:
                if name == VIEW_TIMEOUT:
                    root = terminal(doc, VIEW, users[i], outcome='timeout')
                else:
                    root = terminal(doc, name, users[i])
                if name in (VIEW, VIEW_TIMEOUT):
                    values = _attrs(root)
                    view_attempts[name] = (values['app.flow.id'], values['app.flow.attempt'])
                if identity(root) != owners[i]:
                    raise ValueError('foreign-media-session')
            if _hex(root['traceId']) != key['trace'] or _hex(root['spanId']) != key['id']:
                raise ValueError('wrong-exported-terminal')
    if first_frame:
        flow, attempt = view_attempts[VIEW_TIMEOUT]
        if attempt != 1 or view_attempts[VIEW] != (flow, 2):
            raise ValueError('unlinked-first-frame-retry')
    if any(left == right for left, right in zip(*owners)):
        raise ValueError('shared-owner')


def verify(receipt, password):
    deadline = time.monotonic() + 55
    failure = 'unavailable'
    while time.monotonic() < deadline:
        try:
            validate(receipt, lambda trace: read_trace(trace, password))
            return
        except URLError:
            failure = 'grafana-unavailable'
        except ValueError as exc:
            failure = str(exc) if re.fullmatch('[a-z-]+', str(exc)) else 'invalid-readback'
        time.sleep(2)
    raise RuntimeError(failure)
