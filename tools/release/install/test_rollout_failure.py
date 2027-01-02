"""Failed rollout markers reveal only bounded, validated progress."""
import unittest
from pathlib import Path
import json
import subprocess
import tempfile
from unittest.mock import patch

from .rollout_failure import classify


class RolloutFailureTests(unittest.TestCase):
    def test_cleanup_marker_does_not_hide_last_progress(self):
        raw = ('rollout_started 1\nmaintenance_requested 2\n'
               'maintenance_enabled 3\nmaintenance_disabled 4\n')
        self.assertEqual('rollout_after_maintenance_enabled', classify(raw))

    def test_normal_prefix_reports_last_completed_stage(self):
        raw = 'rollout_started 1\nmaintenance_requested 2\n'
        self.assertEqual('rollout_after_maintenance_requested', classify(raw))

    def test_invalid_or_private_content_never_becomes_a_public_phase(self):
        for raw in ('', 'private-canary 1\n', 'rollout_started 2\nmaintenance_requested 1\n',
                    'rollout_started 1\nrollout_started 2\n', 'x' * 8193):
            with self.subTest(raw=raw[:40]):
                self.assertEqual('deployment_rollout', classify(raw))

    def test_installer_retains_progress_when_rollout_fails(self):
        from .docker import deploy
        from .diagnostics import FailureReceipt
        marks = []
        def failed_rollout(argv, *, env, check):
            Path(env['VOICE_PLATFORM_DELIVERY_PHASES']).write_text(
                'rollout_started 1\nmaintenance_requested 2\nmaintenance_enabled 3\n'
                'maintenance_disabled 4\n', encoding='utf-8')
            raise subprocess.CalledProcessError(1, 'private-canary')
        with tempfile.TemporaryDirectory() as tmp:
            with patch('tools.release.install.docker.docker', side_effect=[json.dumps({'services': {'api': {}}}), 'one', '']), \
                 patch('tools.release.install.docker.prepare_rollout', return_value=Path(tmp)/'script'), \
                 patch('tools.release.install.docker.subprocess.run', side_effect=failed_rollout):
                with self.assertRaises(subprocess.CalledProcessError):
                    deploy(Path(tmp), {'components': {}}, mark=marks.append)
        self.assertEqual('rollout_after_maintenance_enabled', marks[-1])
        self.assertNotIn('private-canary', str(marks))
        FailureReceipt(None).mark(marks[-1])

    def test_writer_guard_failure_is_reported_before_any_rollout(self):
        from .docker import deploy
        from .diagnostics import FailureReceipt
        marks = []
        with patch('tools.release.install.docker.docker', side_effect=[json.dumps({'services': {'api': {}}}), 'one\ntwo']), \
             patch('tools.release.install.docker.subprocess.run') as rollout:
            with self.assertRaises(ValueError):
                deploy(Path('/retained'), {'components': {}}, mark=marks.append)
        self.assertEqual('deployment_writer_topology', marks[-1])
        FailureReceipt(None).mark(marks[-1])
        rollout.assert_not_called()

    def test_public_delivery_accepts_only_the_fixed_failure_codes(self):
        from .diagnostics import failure_response
        from .rollout_failure import PHASES
        from tools.release.delivery.receipt import INSTALL_FAILURE_CODES
        for phase in PHASES:
            self.assertEqual(phase, failure_response(phase)['phase'])
            self.assertIn('installer_' + phase, INSTALL_FAILURE_CODES)
        with self.assertRaises(ValueError):
            failure_response('rollout_after_private_canary')
