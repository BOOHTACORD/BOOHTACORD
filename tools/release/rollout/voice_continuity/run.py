"""Isolated Linux Docker exercise of the real switch, SFU probe and two-way audio."""
import argparse
import json
import select
import secrets
import subprocess
import tempfile
import time
from pathlib import Path

from tools.release.install.continuity.room_service import RoomService
from tools.release.install.continuity.switch import switch
from tools.release.install.continuity.watch import Watch, participants, require_idle


def exercise(directory, interrupt):
    secret = secrets.token_hex(32)
    project = 'voice-check-' + secrets.token_hex(6)
    compose = ['docker', 'compose', '-p', project, '-f', str(directory / 'compose.json')]
    config = directory / 'Caddyfile'
    config.write_text(':8080 {\n reverse_proxy livekit:7880\n}\n')
    services = {
        'livekit': {'image': 'livekit/livekit-server:v1.13.7',
                    'environment': {'LIVEKIT_KEYS': 'localkey: ' + secret},
                    'command': ['--bind', '0.0.0.0']},
        'proxy': {'image': 'caddy:2.10.0-alpine', 'volumes': [str(config) + ':/etc/caddy/Caddyfile:ro']},
    }

    def release(version):
        for name in ('api', 'web'):
            services[name] = {'image': 'alpine:3.22', 'command': ['sleep', '180'],
                              'labels': {'fixture': version}, 'stop_grace_period': '1s'}
        (directory / 'compose.json').write_text(json.dumps({'services': services}))

    def container(name):
        return subprocess.check_output([*compose, 'ps', '-q', name], text=True).strip()

    def address(name):
        return subprocess.check_output(['docker', 'inspect', '--format',
            '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}', container(name)], text=True).strip()

    release('before')
    try:
        subprocess.run([*compose, 'up', '-d'], check=True)
        service = RoomService(address('livekit'), 'localkey', secret)
        url = 'ws://' + address('proxy') + ':8080'
        peers = Path(__file__).with_name('peers.mjs')
        with subprocess.Popen(['node', str(peers)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              text=True) as clients:
            try:
                print(json.dumps({'secret': secret, 'url': url}), file=clients.stdin, flush=True)
                if not select.select([clients.stdout], [], [], 40)[0] or clients.stdout.readline().strip() != 'READY':
                    raise RuntimeError('Fixture did not establish audio')
                try:
                    require_idle(service)
                except ValueError:
                    pass
                else:
                    raise RuntimeError('Active session did not block maintenance')
                before = {name: container(name) for name in services}
                with Watch(lambda: participants(service), interval=0.25) as watch:
                    if len(watch.seen) != 2:
                        raise RuntimeError('Missing active participant')
                    release('after')
                    if interrupt:
                        subprocess.run([*compose, 'stop', '-t', '1', 'livekit'], check=True)
                    switch(compose, False)
                    time.sleep(2)
                for name, old in before.items():
                    new = container(name)
                    if not new or (new == old) != (name in ('livekit', 'proxy')):
                        raise RuntimeError('Unexpected container replacement')
                print('finish', file=clients.stdin, flush=True)
                if clients.wait(timeout=12):
                    raise RuntimeError('Peer check failed')
                print(clients.stdout.read().strip(), watch.receipt())
            finally:
                if clients.poll() is None:
                    clients.terminate()
    finally:
        subprocess.run([*compose, 'down', '--volumes', '--timeout', '2'], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--interrupt', action='store_true', help='Negative control: expect a failed check')
    with tempfile.TemporaryDirectory() as tmp:
        exercise(Path(tmp), parser.parse_args().interrupt)
