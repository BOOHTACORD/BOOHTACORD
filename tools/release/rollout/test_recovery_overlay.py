import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from .test_align_existing_private_network import MODULE


class RecoveryOverlayTests(unittest.TestCase):
    def test_recovery_renders_all_services_again_after_alignment(self):
        import os
        for worker in (False, True):
            with self.subTest(worker=worker), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp).resolve()
                overlay = root / 'deploy/join-sounds/compose.yaml'
                overlay.parent.mkdir(parents=True)
                overlay.touch()
                (root / 'deploy/compose.yaml').touch()
                env = root / '.env'
                env.write_text('PRIVATE_PROXY_IP=192.0.2.1')
                destination = root / 'recovery'
                destination.touch()
                values = {'JOIN_SOUND_PROCESSOR_IMAGE': 'worker' if worker else ''}
                results = ['[{"Subnet":"172.25.0.0/24"}]', 'proxy',
                           '{"voice-platform_private":{"IPAddress":"172.25.0.2"}}']
                def render(command):
                    self.assertEqual(worker, str(overlay) in command)
                    services = {'join-sound-processor': {'image': 'worker'}} if worker else {}
                    current = dict(line.split('=', 1) for line in env.read_text().splitlines())
                    services['proxy'] = {'networks': {'private': {'ipv4_address': current['PRIVATE_PROXY_IP']}}}
                    return {'name': 'voice-platform', 'networks': {'private': {}}, 'services': services}
                with patch.dict(os.environ, values), patch.object(MODULE, 'output', side_effect=results), \
                     patch.object(MODULE, 'load_compose_configuration', side_effect=render), \
                     patch.object(MODULE, 'ensure_postgres_connected'):
                    MODULE.main(root, env, destination)
                services = json.loads(destination.read_text())['services']
                self.assertEqual(worker, 'join-sound-processor' in services)
                self.assertEqual('172.25.0.2', services['proxy']['networks']['private']['ipv4_address'])
