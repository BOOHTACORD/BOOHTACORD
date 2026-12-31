"""Arm bounded Caddy retries in-place without changing the signed mount or SFU."""
from collections import Counter
import copy
import json
import subprocess

from tools.release.bundle.manifest import require
from .barrier import barrier, install


def handlers(value):
    if isinstance(value, dict):
        if value.get('handler') == 'reverse_proxy':
            yield value
        for child in value.values():
            yield from handlers(child)
    elif isinstance(value, list):
        for child in value:
            yield from handlers(child)


def policy(base):
    result = copy.deepcopy(base)
    counts = Counter()
    for handler in handlers(result):
        upstream, = handler['upstreams']
        dial = upstream['dial']
        counts[dial] += 1
        if dial in ('api:8080', 'web:80'):
            require('load_balancing' not in handler, 'Unexpected existing upstream policy')
            # Caddy can retry any failed dial. After connection only safe reads may retry.
            handler['load_balancing'] = {
                'try_duration': 12_000_000_000,
                'try_interval': 100_000_000,
                'retry_match': [{'method': ['GET', 'HEAD']}],
            }
    require(counts == {'api:8080': 4, 'web:80': 1, 'livekit:7880': 1},
            'Unexpected signed upstream set')
    install(result['apps']['http']['servers'])
    return result


def command(compose, *args, data=None):
    return subprocess.run([*compose, 'exec', '-T', 'proxy', *args], input=data,
                          capture_output=True, timeout=15, check=True).stdout


def read(compose, *, mounted=False):
    if mounted:
        raw = command(compose, 'caddy', 'adapt', '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile')
    else:
        raw = command(compose, 'wget', '-qO-', 'http://127.0.0.1:2019/config/')
    return json.loads(raw)


def reload(compose, wanted):
    data = json.dumps(wanted).encode()
    command(compose, 'caddy', 'validate', '--config', '-', data=data)
    command(compose, 'caddy', 'reload', '--config', '-', data=data)


def ensure(compose, require_idle):
    # The signed mount is verified by plan.preserved before this call.
    base = read(compose, mounted=True)
    live = read(compose)
    wanted = policy(base)
    if live == wanted:
        return
    require(live == base, 'Unexpected active Caddy configuration')
    # A config reload can disconnect upgraded RTC streams. Never reload during a call.
    require_idle()
    reload(compose, wanted)
    require(read(compose) == wanted, 'Caddy handover policy was not applied')
