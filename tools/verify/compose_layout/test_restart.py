"""Exercise the resolved production services with a simulated Docker restart loop."""
from pathlib import Path
import os
import tempfile
import unittest
from unittest.mock import patch

from .check import resolve


DAEMONS = {'api', 'web', 'proxy', 'livekit', 'redis', 'postgres', 'egress', 'join-sound-processor'}


class RecoveryPolicyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parents[3]
        image = 'voice-platform-join-sound-processor@sha256:' + 'a' * 64
        with patch.dict(os.environ, {'JOIN_SOUND_PROCESSOR_IMAGE': image}):
            cls.services = resolve(root, 'deploy/compose.yaml', 'deploy/join-sounds/compose.yaml')['services']

    def candidates(self, exited, stopped=()):
        return {name for name in exited if self.services[name].get('restart') == 'unless-stopped'
                and name not in stopped}

    def test_individual_crash_and_boot_only_restart_long_lived_services(self):
        for name in DAEMONS:
            with self.subTest(service=name):
                self.assertEqual(self.candidates([name]), {name})
        self.assertEqual(self.candidates(self.services), DAEMONS)
        for name, service in self.services.items():
            if name not in DAEMONS:
                self.assertEqual(service.get('restart', 'no'), 'no')
            self.assertNotIn('restart_policy', service.get('deploy', {}))

    def test_planned_stop_is_preserved_through_boot(self):
        for name in DAEMONS:
            with self.subTest(service=name):
                self.assertEqual(self.candidates(self.services, [name]), DAEMONS - {name})

    def test_delayed_dependencies_recover_on_retry_without_replaying_initializers(self):
        # Synthetic process exits and health probes, not a Docker timing guarantee.
        for dependency, client in [('redis', 'livekit'), ('postgres', 'api')]:
            with self.subTest(dependency=dependency):
                self.assertIn('healthcheck', self.services[dependency])
                pending = self.candidates(self.services)
                ready = {}
                for tick in (0, 5, 10, 15):
                    for service in sorted(pending):
                        if service == dependency and tick < 10:
                            continue
                        if service == client and dependency not in ready:
                            continue
                        ready[service] = tick
                    pending = self.candidates(pending - ready.keys())
                self.assertEqual(set(ready), DAEMONS)
                self.assertEqual(ready[dependency], 10)
                self.assertEqual(ready[client], 15)


class ProxyAddressTests(unittest.TestCase):
    def model(self, legacy_pool=None, **overrides):
        root = Path(__file__).resolve().parents[3]
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ):
            for key in ('PRIVATE_NETWORK_SUBNET', 'PRIVATE_NETWORK_IP_RANGE', 'PRIVATE_PROXY_IP', 'TRUSTED_PROXY_CIDRS'):
                os.environ.pop(key, None)
            os.environ.update(overrides)
            example = (root / '.env.example').read_text(encoding='utf-8')
            if legacy_pool is not None:
                rows = [line for line in example.splitlines() if not line.startswith('PRIVATE_NETWORK_IP_RANGE=')]
                example = '\n'.join([*rows, legacy_pool, ''])
            (Path(tmp) / '.env.example').write_text(example, encoding='utf-8')
            model = resolve(Path(tmp), root / 'deploy/compose.yaml')
        private = model['networks']['private']
        self.assertTrue(private['internal'])
        pool, = private['ipam']['config']
        services = model['services']
        proxy = services['proxy']['networks']['private']['ipv4_address']
        self.assertEqual(services['api']['environment']['TRUSTED_PROXY_CIDRS'], proxy + '/32')
        return pool, proxy

    def test_new_installation_reserves_proxy_outside_dynamic_pool(self):
        from ipaddress import ip_address, ip_network
        pool, proxy = self.model()
        subnet = ip_network(pool['subnet'])
        dynamic = ip_network(pool.get('ip_range', pool['subnet']))
        self.assertTrue(dynamic.subnet_of(subnet))
        self.assertIn(ip_address(proxy), subnet)
        self.assertNotIn(ip_address(proxy), dynamic)

    def test_legacy_network_without_pool_keeps_explicit_ip_and_single_host_trust(self):
        for legacy_pool in ('', 'PRIVATE_NETWORK_IP_RANGE='):
            with self.subTest(legacy_pool=legacy_pool):
                pool, proxy = self.model(legacy_pool, PRIVATE_NETWORK_SUBNET='172.25.0.0/24',
                                         PRIVATE_PROXY_IP='172.25.0.9', TRUSTED_PROXY_CIDRS='172.25.0.9/32')
                self.assertEqual(pool, {'subnet': '172.25.0.0/24'})
                self.assertEqual(proxy, '172.25.0.9')
