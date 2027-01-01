"""Run the retained launcher against isolated Docker, HTTP and SFU stand-ins."""
import os
from pathlib import Path
import shutil
import unittest
from unittest.mock import patch

from tools.release.rollback.rollout import transition
from ..docker import deploy
from .test_transition import Fixture, release


@unittest.skipUnless(os.name == 'posix', 'Linux rollout script')
class LauncherTests(Fixture, unittest.TestCase):
    def setUp(self):
        super().setUp()
        scripts = Path(__file__).resolve().parents[2] / 'rollout'
        destination = self.root / 'tools/release/rollout'
        destination.mkdir(parents=True)
        for name in ['deploy-images.sh','livekit_private_path.py','assert-proxy-networks.sh']:
            shutil.copyfile(scripts / name, destination / name)
        check = self.root / 'tools/ops/attachment_headroom/check-attachment-volume-headroom.sh'
        check.parent.mkdir(parents=True)
        check.write_text('exit 0')
        (self.root / '.env').write_text('PUBLIC_HOST=fixture.invalid\nJOIN_SOUND_PROCESSOR_IMAGE=old\n')
        directory = self.root / 'bin'
        directory.mkdir()
        for name in ['sleep','curl','python3','docker']:
            script = directory / name
            script.write_text('#!/bin/bash\n' + (DOCKER if name == 'docker' else 'exit 0'))
            script.chmod(0o700)
            self.assertTrue(os.access(script, os.X_OK))
        self.log = self.root / 'commands'
        env = patch.dict(os.environ, PATH=str(directory)+':'+os.environ['PATH'], LOG=str(self.log))
        self.addCleanup(env.stop)
        env.start()

    def test_normal_maintenance_launcher(self):
        with patch('tools.release.install.docker.plan.compatible', return_value=False):
            deploy(self.root, release(False), release(True))
        self.assertIn('--no-build api web', self.log.read_text())
        self.assertNotIn('--remove-orphans', self.log.read_text())
        self.assertEqual(self.cid, '')

    def test_explicit_rollback_with_emergency_network(self):
        self.log.with_suffix('.fail').touch()
        with patch('tools.release.rollback.rollout.identities', return_value={}), \
                patch('tools.release.rollback.rollout.prepare_environment'), \
                patch('tools.release.rollback.rollout.load_images'), \
                patch('tools.release.rollback.rollout.verify_running'):
            transition(self.root, release(False), self.root, release(True), 'unused')
        line, = [line for line in self.log.read_text().splitlines() if '--no-build api web' in line]
        self.assertIn('.compose.recovery.', line)
        self.assertNotIn('--remove-orphans', self.log.read_text())
        self.assertEqual(self.cid, '')

    def test_failed_upgrade_restores_two_components_and_retires_partial_worker(self):
        with patch('tools.release.rollback.rollout.identities', return_value={}), \
                patch('tools.release.rollback.rollout.prepare_environment'), \
                patch('tools.release.rollback.rollout.load_images'), \
                patch('tools.release.rollback.rollout.verify_running', side_effect=[RuntimeError('failed'), None]):
            with self.assertRaisesRegex(RuntimeError, 'failed'):
                transition(self.root, release(True), self.root, release(False), 'unused')
        log = self.log.read_text()
        self.assertLess(log.index('--no-build join-sound-processor'), log.rindex('--no-build api web'))
        self.assertNotIn('--remove-orphans', log)
        self.assertEqual(self.cid, '')


DOCKER = """
echo "$*" >> "$LOG"
if [[ "$*" == *"up -d --wait postgres"* && -f "$LOG.fail" ]]; then
    mv "$LOG.fail" "$LOG.failed"
    echo 'has active endpoints' >&2
    exit 1
fi
if [[ "$*" == *"ps -q proxy"* ]]; then echo proxy; fi
if [[ "$1" == inspect ]]; then echo voice-platform_edge; echo voice-platform_private; fi
"""
