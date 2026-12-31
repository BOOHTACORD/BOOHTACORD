"""Hold new writes at Caddy until the single writer is ready."""
from contextlib import contextmanager
import select
import subprocess
import time

from tools.release.bundle.manifest import require


def install(servers):
    server, = servers.values()
    route, = server['routes']
    group, = route['handle']
    # The listener has no TCP port. Move the socket before creating the
    # marker, so each matching bodyless subrequest waits until release.
    socket = 'unix//run/handover.sock'
    servers['handover'] = {
        'listen': [socket], 'automatic_https': {'disable': True},
        'routes': [{'handle': [{'handler': 'static_response', 'status_code': 200}]}],
    }
    group['routes'].insert(0, {
        'match': [{'path': ['/api', '/api/*'], 'not': [{'method': ['GET', 'HEAD']}],
                   'file': {'root': '/run', 'try_files': ['/handover.active']}}],
        'handle': [{'handler': 'reverse_proxy', 'upstreams': [{'dial': socket}],
                    'transport': {'protocol': 'http', 'keep_alive': {'enabled': False}},
                    'rewrite': {'method': 'GET', 'uri': '/'},
                    'headers': {'request': {'delete': ['*']}},
                    'load_balancing': {'try_duration': 12_000_000_000, 'try_interval': 100_000_000},
                    'handle_response': [{'match': {'status_code': [200]},
                                         'routes': [{'handle': [{'handler': 'vars'}]}]}]}],
    })


# EOF or timeout must also reopen the gate if the installer dies.
HOLD = """
set -eu
cd /run
test -S handover.sock
mv handover.sock handover.hold
trap 'mv handover.hold handover.sock && rm -f handover.active' EXIT
touch handover.active
echo ready
read -r -t 11 signal && test "$signal" = release || exit 1
"""


@contextmanager
def barrier(compose):
    with subprocess.Popen([*compose, 'exec', '-T', 'proxy', 'sh', '-c', HOLD],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as process:
        try:
            require(select.select([process.stdout], [], [], 5)[0] and process.stdout.readline() == b'ready\n',
                    'HTTP barrier unavailable')
            # Let requests already admitted reach the old writer before graceful stop.
            time.sleep(0.25)
            yield
        finally:
            try:
                process.communicate(b'release\n', timeout=3)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
                raise ValueError('HTTP barrier release timed out') from None
        require(process.returncode == 0, 'HTTP barrier expired')
