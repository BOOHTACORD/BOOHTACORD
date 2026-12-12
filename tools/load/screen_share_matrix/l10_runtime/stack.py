"""Compose the portable loopback deployment with owned load provisioning for L10."""
import json
import re
import subprocess
from types import SimpleNamespace

from tools.load.provision.stack import Stack as LoadStack
from tools.qa.client_lifecycle.services import LABEL
from tools.qa.local_features.stack import Stack as PortableStack

ROLES = ('api', 'db', 'egress', 'proxy', 'redis', 'sfu', 'tempo')


def docker(*args):
    return subprocess.check_output(('docker', *args), text=True, timeout=15).strip()


class Stack(PortableStack, LoadStack):
    """One owned disposable deployment: portable Caddy proxy, SFU, Egress and load database."""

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
            services[name.removeprefix(self.owner + '-')] = SimpleNamespace(container=metadata['Id'])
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