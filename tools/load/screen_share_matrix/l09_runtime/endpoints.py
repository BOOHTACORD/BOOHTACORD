"""Pass owned Chromium endpoints to the controller in memory."""
import json
import time
from urllib.parse import urlsplit, urlunsplit

from .lab import docker


def _read_endpoint(service):
    deadline = time.monotonic() + 40
    while time.monotonic() < deadline:
        if docker('inspect', '--format', '{{.State.Running}}', service.container) != 'true':
            raise RuntimeError('Owned browser exited during isolated setup')
        for line in docker('logs', service.container).splitlines():
            if not line.startswith('{"playwright":'):
                continue
            data = json.loads(line)
            remote = urlsplit(data['playwright'])
            origin = urlsplit(data['origin'])
            if remote.scheme != 'ws' or not remote.port:
                raise RuntimeError('Invalid private Playwright endpoint')
            if origin.scheme != 'http' or origin.hostname != '127.0.0.1' or not origin.port:
                raise RuntimeError('Expected a loopback signaling origin')
            endpoint = urlunsplit(remote._replace(netloc=f'{service.address}:{remote.port}'))
            return {'playwright': endpoint, 'origin': data['origin']}
        time.sleep(0.5)
    raise TimeoutError('Timed out waiting for an owned Chromium endpoint')


def browser_routes(lab):
    return {role: _read_endpoint(lab.services[role]) for role in ('sender', 'viewer', 'control')}
