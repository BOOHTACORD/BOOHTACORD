"""Windows Docker must mount the disposable built web files at a Linux path."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from .stack import Stack


class WindowsStackTest(unittest.TestCase):
    def test_proxy_mounts_only_web_dist_read_only(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dist = root / 'clients/web/dist'
            dist.mkdir(parents=True)
            stack = Stack(root, root)
            original_mount = str(root) + ':' + str(root) + ':ro'
            with patch('tools.qa.local_features.stack.sys.platform', 'win32'), \
                 patch('tools.qa.client_lifecycle.stack.Stack.container') as create:
                stack.container('proxy', 'caddy:test', '-v', original_mount, network=False)
            args = create.call_args.args
            self.assertNotIn(original_mount, args)
            self.assertIn('--mount', args)
            self.assertIn(f'type=bind,source={dist.resolve()},target=/qa-web,readonly', args)
            self.assertIn('root * "/qa-web"', (root/'caddy-config'/'Caddyfile').read_text())
            self.assertTrue(create.call_args.kwargs['network'])
