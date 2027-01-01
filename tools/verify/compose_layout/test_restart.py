"""Exercise the resolved production services with a simulated Docker restart loop."""
from pathlib import Path
import os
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
