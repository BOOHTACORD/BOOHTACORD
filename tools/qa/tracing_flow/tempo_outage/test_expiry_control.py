"""Checks for scoped Collector expiry and cleanup of the owned Tempo fixture."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, call, patch

from . import expiry_control as control


class ExpiryControlTests(unittest.TestCase):
    def test_requires_an_expiry_drop_from_the_tempo_exporter(self):
        expired = 'Exporting failed. Dropping data. {"name":"otlphttp/tempo","error":"no more retries left"}'
        self.assertTrue(control._expiry_line(expired))
        self.assertFalse(control._expiry_line(expired.replace('otlphttp/tempo', 'other-exporter')))
        self.assertFalse(control._expiry_line('otlphttp/tempo Exporting failed. Will retry the request after interval'))
        self.assertFalse(control._expiry_line('otlphttp/tempo Dropping data. Sending queue is full'))
        self.assertFalse(control._expiry_line('otlphttp/tempo retry budget will be reached'))

    def test_failed_window_unpauses_without_signaling_recovery(self):
        with (tempfile.TemporaryDirectory() as directory,
              patch.object(control, 'wait_for_marker'),
              patch.object(control, 'owned_container', side_effect=['tempo', 'collector']),
              patch.object(control, 'state', side_effect=['true/false', 'true/false', 'true/true',
                                                         'true/true', 'true/false']),
              patch.object(control, '_expiry_window', side_effect=RuntimeError('collector window unavailable')),
              patch.object(control, 'docker') as docker):
            sync = Path(directory)
            with self.assertRaisesRegex(RuntimeError, 'collector window unavailable'):
                control.during_tempo_expiry(Mock(), sync, Mock())
            self.assertTrue((sync / 'paused').is_file())
            self.assertFalse((sync / 'restored').exists())
            self.assertEqual(docker.call_args_list, [call('pause', 'tempo'), call('unpause', 'tempo')])
