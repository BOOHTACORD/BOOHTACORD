"""Focused source-binding regression tests."""
import subprocess
import tempfile
import unittest
from pathlib import Path

from .flutter_attempt_source import FlutterAttemptSourceError, verify_attempt_source

APP_FILE = 'clients/flutter/lib/roster.dart'
TEST = 'clients/flutter/test/roster_test.dart'
APP_BYTES = b'void roster() {}\n'
HARNESS_BYTES = b'void roster() { return; }\n'
CRLF_BYTES = HARNESS_BYTES.replace(b'\n', b'\r\n')


class FlutterAttemptSourceTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.git('init', '-q')
        self.git('config', 'user.email', 'qa@example.invalid')
        self.git('config', 'user.name', 'QA')

    def git(self, *args):
        return subprocess.check_output(['git', '-C', str(self.root), *args], stderr=subprocess.DEVNULL)

    def write(self, name, content):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)

    def commit(self, message, **files):
        for name, content in files.items():
            self.write(name, content)
        self.git('add', '--', *files)
        self.git('commit', '-qm', message)

    def blob_of(self, sha, path):
        return self.git('rev-parse', sha + ':' + path).decode('ascii').strip()

    def baseline(self, **extra):
        self.commit('app baseline', **{APP_FILE: APP_BYTES, TEST: APP_BYTES, **extra})
        self.app = self.git('rev-parse', 'HEAD').decode('ascii').strip()

    def overlay(self):
        self.baseline()
        self.commit('harness overlay', **{TEST: HARNESS_BYTES})
        self.harness = self.git('rev-parse', 'HEAD').decode('ascii').strip()
        self.git('checkout', '-q', '--detach', self.app)
        self.write(TEST, HARNESS_BYTES)

    def verify(self, paths, app=None, harness=None):
        return verify_attempt_source(self.root, app or self.app, harness or self.harness, paths)

    def test_clean_candidate_at_app_sha_is_verified(self):
        self.baseline()
        self.harness = self.app
        proof = self.verify({TEST})
        self.assertEqual((proof['app_sha'], proof['harness_sha']), (self.app, self.app))
        self.assertEqual(proof['blobs'], {TEST: self.blob_of(self.app, TEST)})
        self.assertRegex(proof['allowed_digest'], r'^[0-9a-f]{64}$')

    def test_baseline_with_explicit_overlay_is_verified(self):
        self.overlay()
        proof = self.verify({TEST})
        self.assertEqual((proof['app_sha'], proof['harness_sha']), (self.app, self.harness))
        self.assertEqual(proof['blobs'], {TEST: self.blob_of(self.harness, TEST)})
        self.assertNotEqual(proof['blobs'][TEST], self.blob_of(self.app, TEST))
        self.assertEqual(proof, self.verify({TEST}))

    def test_wrong_app_sha_and_ref_names_are_rejected(self):
        self.overlay()
        for wrong in (self.harness, '0' * 40):
            with self.assertRaisesRegex(FlutterAttemptSourceError, 'HEAD is not the app SHA'):
                self.verify({TEST}, app=wrong)
        for bad in ('main', 'HEAD', self.app[:12], self.app.upper()):
            with self.assertRaisesRegex(FlutterAttemptSourceError, 'full commit SHA'):
                self.verify({TEST}, app=bad)
            with self.assertRaisesRegex(FlutterAttemptSourceError, 'full commit SHA'):
                self.verify({TEST}, harness=bad)

    def test_wrong_overlay_content_is_rejected(self):
        self.overlay()
        self.write(TEST, b'void roster() { tampered(); }\n')
        with self.assertRaisesRegex(FlutterAttemptSourceError, 'differs from harness blob'):
            self.verify({TEST})

    def test_unrelated_tracked_untracked_and_staged_changes_block(self):
        self.overlay()
        self.write(APP_FILE, b'void roster() { unrelated(); }\n')
        with self.assertRaisesRegex(FlutterAttemptSourceError, 'unexpected tracked changes'):
            self.verify({TEST})
        self.git('checkout', '-q', '--', APP_FILE)
        self.write('clients/flutter/test/scratch_test.dart', APP_BYTES)
        with self.assertRaisesRegex(FlutterAttemptSourceError, 'unexpected untracked files'):
            self.verify({TEST})
        self.git('add', '--', TEST)
        with self.assertRaisesRegex(FlutterAttemptSourceError, 'staged changes'):
            self.verify({TEST})

    def test_autocrlf_crlf_checkout_is_accepted(self):
        self.overlay()
        self.git('config', 'core.autocrlf', 'true')
        self.write(TEST, CRLF_BYTES)
        self.assertEqual(self.verify({TEST})['blobs'], {TEST: self.blob_of(self.harness, TEST)})
        self.assertEqual((self.root / TEST).read_bytes(), CRLF_BYTES)

    def test_explicit_negative_text_rejects_crlf_only_difference(self):
        self.baseline(**{'.gitattributes': (TEST + ' -text\n').encode()})
        self.commit('harness overlay', **{TEST: HARNESS_BYTES})
        self.harness = self.git('rev-parse', 'HEAD').decode('ascii').strip()
        self.git('checkout', '-q', '--detach', self.app)
        self.write(TEST, CRLF_BYTES)
        with self.assertRaisesRegex(FlutterAttemptSourceError, 'differs from harness blob'):
            self.verify({TEST})
