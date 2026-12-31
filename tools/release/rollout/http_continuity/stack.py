"""Build the same isolated Caddy and delayed HTTP services for both exercises."""
import json
from pathlib import Path

from tools.ci.native.process import ROOT


def stack(file, **extra):
    services = {**extra, 'proxy': {'image': 'caddy:2.10.0-alpine', 'environment': {'PUBLIC_HOST': ':8080'},
                'volumes': [str(ROOT / 'deploy/caddy/Caddyfile') + ':/etc/caddy/Caddyfile:ro']}}

    def release(version):
        for name, port in [('api', '8080'), ('web', '80')]:
            services[name] = {'image': 'python:3.12.15-slim',
                              'volumes': [str(Path(__file__).with_name('service.py')) + ':/fixture.py:ro'],
                              'command': ['python', '/fixture.py', port, version], 'stop_grace_period': '1s'}
        file.write_text(json.dumps({'services': services}))

    return services, release
