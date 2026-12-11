"""Read the exact browser terminals from the owned Grafana Tempo proxy."""
import json
import re
import time
from urllib.error import URLError

from ..kick_graph import _hex
from ..kick_readback import read_trace
from .screen_checks import JOIN, RECONNECT, START, STOP, VIEW, identity, join, terminal


def validate(receipt, lookup):
    users = receipt['users']
    if len(set(users)) != 2 or len(users) != 2 or not all(users):
        raise ValueError('distinct-users')
    owners = []
    traces = set()
    viewer = (JOIN, VIEW, RECONNECT) if 'recovered' in receipt else (JOIN, VIEW)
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
                root = terminal(doc, name, users[i])
                if identity(root) != owners[i]:
                    raise ValueError('foreign-media-session')
            if _hex(root['traceId']) != key['trace'] or _hex(root['spanId']) != key['id']:
                raise ValueError('wrong-exported-terminal')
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
