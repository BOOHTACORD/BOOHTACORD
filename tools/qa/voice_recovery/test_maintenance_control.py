"""Exercise the maintenance operator's fixture authentication and ownership."""
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from .control import outage_control
from .test_control import request


class MaintenanceControlTest(unittest.TestCase):
    def test_scoped_operator_is_opt_in(self):
        owner = 'qa-client-0123456789abcdef'
        stack = SimpleNamespace(owner=owner, resources=[('container', owner+'-api')])
        with outage_control(stack) as config:
            self.assertEqual(request(config, '/maintenance-enable'), 404)
        with patch('tools.qa.voice_recovery.control.inspect_owner') as inspect, \
                patch('tools.qa.voice_recovery.control.run') as execute, outage_control(stack, maintenance=True) as config:
            self.assertEqual(request(config, '/maintenance-enable', 'wrong'), 403)
            inspect.return_value = 'another-owner'
            self.assertEqual(request(config, '/maintenance-disable'), 500)
            execute.assert_not_called()
            inspect.return_value = owner
            for mode in ('enable', 'disable'):
                self.assertEqual(request(config, '/maintenance-'+mode), 204)
                self.assertEqual(execute.call_args.args,
                                 ('docker', 'exec', owner+'-api', '/maintenance-admission', '--'+mode))
