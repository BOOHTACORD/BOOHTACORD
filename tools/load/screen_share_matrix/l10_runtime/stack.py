"""Compose the portable loopback deployment with owned load provisioning for L10."""
import json
import re
import subprocess
from types import SimpleNamespace

from tools.load.provision.stack import Stack as LoadStack
from tools.qa.client_lifecycle.services import LABEL, run
from tools.qa.local_features.stack import Stack as PortableStack

ROLES = ('api', 'db', 'egress', 'proxy', 'redis', 'sfu', 'tempo')


def docker(*args):
    return subprocess.check_output(('docker', *args), text=True, timeout=15).strip()


class Stack(PortableStack, LoadStack):
    """One owned disposable deployment: portable Caddy proxy, SFU, Egress and load database."""

    def __init__(self, root, work, *, egress_cpus=2):
        if type(egress_cpus) is not int or egress_cpus < 1:
            raise ValueError('Expected positive integer Egress CPUs')
        super().__init__(root, work)
        self.egress_cpus = egress_cpus
        self.engine_cpus = None
        self.egress_limits = None

    def verify_budget(self):
        cpus = int(docker('info', '--format', '{{.NCPU}}'))
        if cpus < self.egress_cpus:
            raise ValueError('Egress CPU quota exceeds local Docker CPU count')
        self.engine_cpus = cpus
        return cpus

    def container(self, role, image, *args, **options):
        if role != 'egress':
            return super().container(role, image, *args, **options)
        if self.engine_cpus is None or options != {'memory': '2g'}:
            raise ValueError('Expected a checked budget and standard Egress configuration')
        name = self.owner + '-egress'
        run('docker', 'run', '-d', '--name', name, '--label', LABEL+'='+self.owner,
            f'--cpus={self.egress_cpus}', '--memory=2g', '--network', self.owner,
            *args, image, stdout=subprocess.DEVNULL)
        self.resources.append(('container', name))

    def owned_services(self):
        """Verify every labelled running container against this exact per-run owner."""
        if not re.fullmatch(r'qa-client-[0-9a-f]{16}', self.owner):
            raise ValueError('Expected exact disposable QA owner')
        names = docker('ps', '--filter', f'label={LABEL}={self.owner}',
                       '--format', '{{.Names}}').splitlines()
        services = {}
        for name in names:
            if not name.startswith(self.owner + '-'):
                raise ValueError('Unexpected named service on owned stack')
            metadata, = json.loads(docker('inspect', name))
            if metadata['Config']['Labels'].get(LABEL) != self.owner or not metadata['State']['Running']:
                raise ValueError('Disposable service changed')
            role = name.removeprefix(self.owner + '-')
            if role == 'egress':
                host = metadata['HostConfig']
                self.egress_limits = dict(nanoCpus=host['NanoCpus'], memoryBytes=host['Memory'],
                                          image=metadata['Image'])
                if host['NanoCpus'] != self.egress_cpus * 10**9 or host['Memory'] != 2 * 1024**3:
                    raise ValueError('Owned Egress quota differs from requested limits')
            services[role] = SimpleNamespace(container=metadata['Id'])
        if set(services) != set(ROLES):
            raise ValueError('Expected the complete L10 stack')
        self.services = services
        return services

    def remaining_owned(self):
        """Find leftover resources tagged for this exact disposable run."""
        if not re.fullmatch(r'qa-client-[0-9a-f]{16}', self.owner):
            raise ValueError('Expected exact disposable QA owner')
        return {kind: ids for kind in ('container', 'network', 'image', 'volume')
                if (ids := docker(kind, 'ls', '-aq' if kind == 'container' else '-q',
                                  '--filter', f'label={LABEL}={self.owner}').splitlines())}