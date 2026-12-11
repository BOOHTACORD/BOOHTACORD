"""Regression checks for the disposable outage fixture."""
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from tools.qa.tracing_flow.tempo_outage import tempo_control as control


class TempoControlTests(unittest.TestCase):
    def test_foreign_container_denied(self):
        stack = SimpleNamespace(owner='owned', resources=[('container', 'owned-tempo')])
        with patch.object(control, 'docker', side_effect=['a' * 64, 'foreign']) as docker:
            with self.assertRaisesRegex(RuntimeError, 'owner mismatch'):
                control.owned_container(stack, 'tempo')
        self.assertEqual(docker.call_count, 2)

    def test_failure_after_pause_unpauses(self):
        stack, process = Mock(), Mock()
        with (tempfile.TemporaryDirectory() as directory,
              patch.object(control, 'owned_container', side_effect=['tempo', 'collector']),
              patch.object(control, 'state', side_effect=['true/false', 'true/false',
                                                           'true/true', 'true/true', 'true/false']),
              patch.object(control, 'wait_for_marker', side_effect=[None, RuntimeError('missing accepted')]),
              patch.object(control, 'docker') as docker):
            sync = Path(directory)
            with self.assertRaisesRegex(RuntimeError, 'missing accepted'):
                control.during_tempo_outage(stack, sync, process)
            self.assertTrue((sync / 'paused').is_file())
            self.assertFalse((sync / 'restored').exists())
            self.assertEqual([call.args for call in docker.call_args_list],
                             [('pause', 'tempo'), ('unpause', 'tempo')])
