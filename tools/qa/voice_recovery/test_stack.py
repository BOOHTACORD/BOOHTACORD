from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from .stack import Stack


class StackTest(TestCase):
    def test_rejects_public_unspecified_and_non_ipv4_ice_addresses(self):
        for address in ['8.8.8.8', '0.0.0.0', '::1', '169.254.1.2']:
            with self.subTest(address=address), self.assertRaises(ValueError):
                Stack(Path('/qa'), Path('/work'), ice_address=address)

    def test_changes_only_owned_media_bindings_and_advertised_ice_address(self):
        stack = Stack(Path('/qa'), Path('/work'), ice_address='172.28.0.2')
        with patch('tools.qa.voice_recovery.stack.Base.container') as create:
            stack.container('sfu', 'pinned-image', '--publish', '127.0.0.1:4980:4980/tcp',
                '--publish', '127.0.0.1:4981:4981/tcp', '--publish', '127.0.0.1:4982:4982/udp',
                command=('--config', '/qa/config', '--node-ip', '127.0.0.1'))
            args = create.call_args.args
            self.assertIn('127.0.0.1:4980:4980/tcp', args)
            self.assertIn('172.28.0.2:4981:4981/tcp', args)
            self.assertIn('172.28.0.2:4982:4982/udp', args)
            self.assertEqual(create.call_args.kwargs['command'][-2:], ('--node-ip', '172.28.0.2'))

    def test_default_retains_existing_loopback_fixture(self):
        stack = Stack(Path('/qa'), Path('/work'))
        with patch('tools.qa.voice_recovery.stack.Base.container') as create:
            stack.container('api', 'pinned-image', '--publish', '127.0.0.1:4920:8080')
            self.assertEqual(create.call_args.args, ('api', 'pinned-image', '--publish', '127.0.0.1:4920:8080'))
