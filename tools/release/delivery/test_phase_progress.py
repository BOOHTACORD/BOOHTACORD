"""Only fixed delivery stage names are visible while a command is running."""
import unittest
from unittest.mock import patch

from .commands import ExecutionFailed
from .phases import Phases, PhaseFailed


class DeliveryProgressTests(unittest.TestCase):
    def test_phase_is_announced_before_execution_without_command_data(self):
        observed = []
        def execute(*args, **kwargs):
            observed.extend(output.call_args_list)
            raise ExecutionFailed('timeout')

        with patch('builtins.print') as output:
            phases = Phases('a' * 40, 'b' * 40, executor=execute)
            with self.assertRaises(PhaseFailed):
                phases.run('current_revision', ['private-canary'])
            self.assertEqual(1, len(observed))
            self.assertEqual(('Delivery phase: current_revision',), observed[0].args)
            self.assertEqual({'flush': True}, observed[0].kwargs)
            self.assertNotIn('private-canary', str(output.call_args_list))

    def test_invalid_phase_is_not_announced(self):
        with patch('builtins.print') as output:
            phases = Phases('a' * 40, 'b' * 40)
            with self.assertRaises(ValueError):
                phases.run('private-canary', ['private-canary'])
            output.assert_not_called()
