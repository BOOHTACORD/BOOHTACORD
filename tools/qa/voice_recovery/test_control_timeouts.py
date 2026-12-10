"""Time limits for the owned local voice recovery fixture."""
import subprocess
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from . import control
from .control import outage_control
from .test_control import request


class ControlTimeoutTests(unittest.TestCase):
    owner = 'qa-client-0123456789abcdef'

    def test_inspect_and_command_fit_in_the_browser_timeout(self):
        with patch.object(subprocess, 'check_output', return_value=self.owner) as read:
            self.assertEqual(control.inspect_owner(self.owner+'-sfu'), self.owner)
        self.assertEqual(read.call_args.kwargs['timeout'], 35)
        total = control.LOCK_TIMEOUT_SECONDS + 2 * control.DOCKER_TIMEOUT_SECONDS
        self.assertLess(total * 1000, control.CONTROL_TIMEOUT_MS)

    def test_command_timeouts_are_reported_by_stage(self):
        stack = SimpleNamespace(owner=self.owner, resources=[('container', self.owner+'-sfu')])
        timeout = subprocess.TimeoutExpired(['docker'], 35)
        for stage in ('ownership', 'docker'):
            with self.subTest(stage=stage), \
                    patch('tools.qa.voice_recovery.control.inspect_owner', return_value=self.owner) as inspect, \
                    patch('tools.qa.voice_recovery.control.run') as execute, \
                    outage_control(stack) as config:
                (inspect if stage == 'ownership' else execute).side_effect = timeout
                self.assertEqual(request(config, '/start-sfu'), 500)
                self.assertEqual(config['diagnostics'][-1]['outcome'], 'timeout')
                self.assertEqual(config['diagnostics'][-1]['stage'], stage)
                if stage == 'ownership':
                    execute.assert_not_called()
                else:
                    self.assertEqual(execute.call_args.kwargs['timeout'], 35)
