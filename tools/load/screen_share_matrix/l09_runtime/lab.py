"""Own one private Linux-Docker media lab per L09 repetition."""
import ipaddress
import json
import subprocess
import uuid
from contextlib import contextmanager
from dataclasses import dataclass

from tools.audio.livekit_fixture import IMAGE as SFU_IMAGE
from tools.load.screen_share_matrix.probe_l01 import require_local_docker

LABEL = 'org.boohtacord.l09.owner'
BROWSER_ENTRY = 'tests/screen_profile/l09_browser/browser.cjs'


def docker(*args, timeout=30):
    return subprocess.check_output(['docker', *args], text=True, timeout=timeout).strip()


@dataclass(frozen=True)
class Service:
    container: str
    address: str


class MediaLab:
    def __init__(self, images):
        self.images = images
        self.owner = f'boohtacord-l09-{uuid.uuid4().hex[:12]}'
        self.network = None
        self.services = {}

    def _start(self, role, number, image, *arguments):
        address = str(self.subnet[number])
        options = ('--shm-size', '1g') if role in ('sender', 'viewer', 'control') else ()
        container = docker('run', '-d', '--pull', 'never', '--network', self.network,
                           '--ip', address, '--label', f'{LABEL}={self.owner}',
                           '--name', f'{self.owner}-{role}', *options, image, *arguments)
        service = Service(container, address)
        self.services[role] = service
        return service

    def start(self):
        self.network = docker('network', 'create', '--internal', '--label',
                              f'{LABEL}={self.owner}', self.owner)
        config, = json.loads(docker('network', 'inspect', self.network))
        if not config['Internal'] or config['Driver'] != 'bridge':
            raise RuntimeError('L09 requires an owned internal bridge')
        self.subnet = ipaddress.IPv4Network(config['IPAM']['Config'][0]['Subnet'])
        sfu = self._start('sfu', 11, SFU_IMAGE, '--dev', '--bind', '0.0.0.0',
                          '--node-ip', str(self.subnet[11]), '--rtc.tcp_port', '0')
        web = self._start('controller', 10, self.images.browser,
                          'node', 'node_modules/vite/bin/vite.js', '--host', '0.0.0.0',
                          '--port', '4801', '--strictPort')
        for role, number in (('sender', 12), ('viewer', 13), ('control', 14)):
            self._start(role, number, self.images.browser, 'node', BROWSER_ENTRY,
                        sfu.address, web.address)

    def _verify_service(self, role):
        service = self.services[role]
        inspected, = json.loads(docker('inspect', service.container))
        address = inspected['NetworkSettings']['Networks'].get(self.owner, {}).get('IPAddress')
        if inspected['Config']['Labels'].get(LABEL) != self.owner or address != service.address:
            raise RuntimeError('L09 service ownership or address changed')
        return service

    def traffic_control(self, role, argv):
        if role not in ('sender', 'viewer', 'sfu') or tuple(argv[:1]) != ('tc',):
            raise ValueError('L09 traffic control is restricted to the intended media namespaces')
        service = self._verify_service(role)
        return docker('run', '--rm', '--pull', 'never', '--network', f'container:{service.container}',
                      '--label', f'{LABEL}={self.owner}', '--cap-drop', 'ALL', '--cap-add',
                      'NET_ADMIN', '--entrypoint', 'tc', self.images.netem, *argv[1:])

    def close(self):
        errors = []
        for service in reversed(self.services.values()):
            try:
                docker('rm', '-f', service.container)
            except (subprocess.SubprocessError, OSError) as exc:
                errors.append(exc)
        if self.network:
            try:
                docker('network', 'rm', self.network)
            except (subprocess.SubprocessError, OSError) as exc:
                errors.append(exc)
        if errors:
            raise RuntimeError('One or more owned L09 resources failed to close') from errors[0]


@contextmanager
def media_lab(images):
    require_local_docker()
    lab = MediaLab(images)
    try:
        lab.start()
        yield lab
    finally:
        lab.close()
