"""Regression checks for the disposable collector outage fixture."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from tools.qa.tracing_flow.collector_outage import control


class CollectorControlTests(unittest.TestCase):
    def test_happy_flow_pauses_and_restores_owned_collector(self):
        stack, child = Mock(), Mock()
        child.poll.return_value = None
        collector, tempo = 'c' * 64, 'd' * 64
        with (tempfile.TemporaryDirectory() as directory,
              patch.object(control, 'owned_container', side_effect=[collector, tempo]),
              patch.object(control, 'state', side_effect=['true/false', 'true/false',
                                                           'true/true', 'true/true', 'true/false',
                                                           'true/true', 'true/false']),
              patch.object(control, 'wait_for_marker') as marker,
              patch.object(control, 'docker') as docker,
              patch.object(control, 'WINDOW_GAP', 0.0),
              patch.object(control, 'MIN_PAUSED', 0.0)):
            sync = Path(directory)
            paused_for = control.during_collector_outage(stack, sync, child)
            self.assertIsInstance(paused_for, float)
            self.assertGreaterEqual(paused_for, 0)
            self.assertTrue((sync / 'paused').is_file())
            self.assertTrue((sync / 'late-window').is_file())
            self.assertTrue((sync / 'restored').is_file())
            self.assertEqual([call.args for call in docker.call_args_list],
                             [('pause', collector), ('unpause', collector)])
            self.assertEqual([call.args[:2] for call in marker.call_args_list],
                             [(sync / 'cut', control.CUT_TIMEOUT),
                              (sync / 'early', control.MARKER_TIMEOUT),
                              (sync / 'late', control.MARKER_TIMEOUT)])

    def test_failed_marker_restores_owned_collector(self):
        stack, child = Mock(), Mock()
        collector, tempo = 'c' * 64, 'd' * 64
        with (tempfile.TemporaryDirectory() as directory,
              patch.object(control, 'owned_container', side_effect=[collector, tempo]),
              patch.object(control, 'state', side_effect=['true/false', 'true/false',
                                                           'true/true', 'true/true', 'true/false']),
              patch.object(control, 'wait_for_marker',
                           side_effect=[None, RuntimeError('marker wait timed out')]),
              patch.object(control, 'docker') as docker):
            sync = Path(directory)
            with self.assertRaisesRegex(RuntimeError, 'marker wait timed out'):
                control.during_collector_outage(stack, sync, child)
            self.assertTrue((sync / 'paused').is_file())
            self.assertFalse((sync / 'restored').exists())
        self.assertEqual([call.args for call in docker.call_args_list],
                         [('pause', collector), ('unpause', collector)])

    def test_failed_ownership_makes_no_mutation(self):
        stack, child = Mock(), Mock()
        with (tempfile.TemporaryDirectory() as directory,
              patch.object(control, 'wait_for_marker'),
              patch.object(control, 'owned_container',
                           side_effect=['c' * 64, RuntimeError('owner mismatch')]) as owned,
              patch.object(control, 'state') as state,
              patch.object(control, 'docker') as docker):
            sync = Path(directory)
            with self.assertRaisesRegex(RuntimeError, 'owner mismatch'):
                control.during_collector_outage(stack, sync, child)
            self.assertFalse((sync / 'paused').exists())
            self.assertFalse((sync / 'restored').exists())
            self.assertEqual([call.args for call in owned.call_args_list],
                             [(stack, 'collector'), (stack, 'tempo')])
        docker.assert_not_called()
        state.assert_not_called()


if __name__ == '__main__':
    unittest.main()
