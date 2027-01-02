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
                env.write_text('PRIVATE_PROXY_IP=192.0.2.1\nPRIVATE_NETWORK_IP_RANGE=192.0.2.128/25\n')
                canonical = root / 'host.env'
                canonical.write_text(env.read_text())
                active = {'Subnet': '172.25.0.0/24'}
                if worker:
                    active['IPRange'] = '172.25.0.128/25'
                destination = root / 'recovery'
                destination.touch()
                values = {'JOIN_SOUND_PROCESSOR_IMAGE': 'worker' if worker else ''}
                results = [json.dumps([active]), 'proxy',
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
                    MODULE.main(root, canonical, destination)
                    expected = active.get('IPRange', '')
                    self.assertEqual(os.environ.get('PRIVATE_NETWORK_IP_RANGE'), expected)
                for target in (env, canonical):
                    values = dict(line.split('=', 1) for line in target.read_text().splitlines())
                    self.assertEqual(values['PRIVATE_NETWORK_IP_RANGE'], expected)
                    self.assertEqual(values['TRUSTED_PROXY_CIDRS'], '172.25.0.2/32')
                services = json.loads(destination.read_text())['services']
                self.assertEqual(worker, 'join-sound-processor' in services)
                self.assertEqual('172.25.0.2', services['proxy']['networks']['private']['ipv4_address'])

    def test_invalid_pool_does_not_change_either_environment(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            env, canonical = root / '.env', root / 'host.env'
            for path in (env, canonical):
                path.write_text('PRESERVE=1')
            active = {'Subnet': '172.25.0.0/24', 'IPRange': '172.26.0.128/25'}
            replies = [json.dumps([active]), 'proxy',
                       '{"voice-platform_private":{"IPAddress":"172.25.0.2"}}']
            with patch.object(MODULE, 'load_compose_configuration', return_value={}), \
                 patch.object(MODULE, 'output', side_effect=replies), \
                 patch.object(MODULE, 'ensure_postgres_connected') as connect:
                with self.assertRaisesRegex(RuntimeError, 'allocation pool'):
                    MODULE.main(root, canonical, root / 'recovery')
                connect.assert_not_called()
            for path in (env, canonical):
                self.assertEqual('PRESERVE=1', path.read_text())
