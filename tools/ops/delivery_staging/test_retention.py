"""Synthetic transport ownership, age, lock and successful acknowledgement."""
import fcntl
import hashlib
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import time
import unittest
from unittest.mock import patch

from . import retention


class StagingTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.lock = self.root / 'lock'
        self.lock.touch()
        self.revision = 'a' * 40
        self.nonce = 'b' * 32
        self.stage = self.root / ('voice-platform-delivery-' + self.nonce)
        self.stage.mkdir(mode=0o700)
        self.marker = self.stage / ('.transport-v1-' + self.revision)
        self.marker.touch(mode=0o600)
        self.archive = self.stage / (self.revision + '.release.tar.gz')
        self.archive.write_bytes(b'partial')
        self.driver = self.stage / (self.revision + '.installer.tar.gz')
        self.now = time.time() + 8 * 86400

    def inspect(self, apply=False, age=None):
        now = self.now if age is None else time.time() + age
        return retention.inspect(self.root, self.lock, os.getuid(), now, apply)

    def test_interruption_install_failure_lost_ack_and_retry(self):
        self.assertEqual(self.inspect(age=3600)[0]['reason'], 'resume_window')
        self.driver.write_bytes(b'driver')
        self.assertEqual(self.inspect(age=86400)[0]['reason'], 'diagnostics')
        plan, = self.inspect()
        self.assertEqual((plan['reason'], plan['bytes']), ('expired', 13))
        self.assertGreater(plan['age_seconds'], 7 * 86400)
        self.assertNotIn(self.nonce, str(plan))
        self.assertTrue(self.archive.exists())
        with self.lock.open() as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            self.assertEqual(self.inspect(True)[0]['reason'], 'installer_busy')
        self.assertEqual(self.inspect(True)[0]['reason'], 'removed')
        self.assertFalse(self.stage.exists())
        self.assertEqual(self.inspect(True), [])

    def test_unknown_content_links_missing_marker_foreign_owner_preserved(self):
        other = self.root / 'untouched'
        other.write_bytes(b'unchanged')
        for action in ('extra', 'hard', 'link', 'no-marker', 'foreign'):
            with self.subTest(action=action):
                if action == 'extra':
                    self.driver = self.stage / 'unknown'
                    self.driver.touch()
                if action == 'hard':
                    os.link(other, self.driver)
                if action == 'link':
                    self.driver.symlink_to(other)
                if action == 'no-marker':
                    self.marker.unlink()
                uid = os.getuid() + int(action == 'foreign')
                rows = retention.inspect(self.root, self.lock, uid, self.now, True)
                self.assertNotEqual(rows[0]['reason'], 'removed')
                self.assertTrue(self.archive.exists())
                self.assertEqual(other.read_bytes(), b'unchanged')
                self.driver.unlink(missing_ok=True)
                self.driver = self.stage / (self.revision + '.installer.tar.gz')
                self.marker.touch(mode=0o600)

    def test_activity_between_plan_and_removal_cancels_cleanup(self):
        snapshot = retention.snapshot
        def changed(fd, owner, now):
            result = snapshot(fd, owner, now)
            if result[0]['reason'] == 'expired':
                self.archive.write_bytes(b'changed')
            return result
        with patch.object(retention, 'snapshot', side_effect=changed):
            self.assertEqual(self.inspect(True)[0]['reason'], 'changed')
        self.assertEqual(self.archive.read_bytes(), b'changed')

    def test_real_readback_wrapper_only_removes_after_success(self):
        script = Path(__file__).parents[2] / 'release/delivery/read_received.sh'
        text = script.read_text().replace('/tmp/', str(self.root) + '/').replace('/opt/', str(self.root) + '/')
        with tarfile.open(self.driver, 'w:gz'):
            pass
        digest = hashlib.sha256(self.driver.read_bytes()).hexdigest()
        python = self.root / 'python3'
        python.write_text('#!/bin/sh\nexit "$CODE"\n')
        python.chmod(0o700)
        for code in (1, 0):
            env = dict(os.environ, PATH=str(self.root) + ':' + os.environ['PATH'],
                       SUDO_UID=str(os.getuid()), CODE=str(code))
            result = subprocess.run(['bash','-s','--',self.revision,digest,'c'*40,self.nonce],
                                    env=env, input=text, text=True, capture_output=True)
            self.assertEqual(result.returncode, code)
            self.assertEqual(self.stage.exists(), bool(code))
