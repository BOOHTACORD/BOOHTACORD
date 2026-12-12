import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from . import flutter_attempt_capture as capture
from .flutter_attempt_fixture import pilot_bytes


class FlutterAttemptCaptureTest(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory(prefix='flutter-capture-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.out = self.root / '.out'
        self.out.mkdir()
        self.flutter = self.root / 'flutter.bat'
        self.flutter.touch()
        self.paths = ['clients/flutter/test/startup_test.dart', 'clients/flutter/test/helper.dart']
        self.source = {'app_sha': 'a' * 40, 'harness_sha': 'b' * 40, 'allowed_digest': 'digest'}
        patcher = patch.object(capture, 'verify_attempt_source', return_value=self.source)
        self.verify = patcher.start()
        self.addCleanup(patcher.stop)

    def capture(self, name='attempt', selected=None):
        return capture.capture_attempt(
            self.root, self.flutter.as_posix(), self.source['app_sha'], self.source['harness_sha'],
            self.paths, self.paths[:1] if selected is None else selected, 'windows', name, 5,
        )

    def native(self, failed=0, malformed=False):
        def run(argv, *, timeout, cwd, stdout, stderr):
            self.assertEqual(self.verify.call_count, 1)
            self.assertEqual(timeout, 5)
            self.assertEqual(cwd, self.root / 'clients/flutter')
            self.assertEqual(argv, [self.flutter.as_posix(), 'test', '--no-pub', '--machine',
                                    '--concurrency=1', 'test/startup_test.dart'])
            stderr.write(b'raw diagnostics')
            stdout.write(b'invalid' if malformed else pilot_bytes(failed))
            if failed:
                raise subprocess.CalledProcessError(1, argv)

        return patch.object(capture, 'run_flutter', side_effect=run)

    def test_completed_attempts_keep_unmodified_artifacts_and_only_sanitized_evidence(self):
        for name, failed in [('green', 0), ('red', 4)]:
            with self.subTest(name=name), self.native(failed):
                self.verify.reset_mock()
                result = self.capture(name)
                self.assertEqual(self.verify.call_count, 2)
                self.assertEqual(result['status'], name.upper())
                self.assertEqual(result['evidence']['counts']['failed'], failed)
                folder = self.out / name
                self.assertEqual((folder / 'stdout.jsonl').read_bytes(), pilot_bytes(failed))
                self.assertEqual((folder / 'stderr.log').read_bytes(), b'raw diagnostics')
                saved = (folder / 'result.json').read_text(encoding='utf-8')
                self.assertNotIn('raw diagnostics', saved)
                self.assertEqual(json.loads(saved), result)

    def test_rejects_repeated_attempt_and_unsafe_selections_without_starting_flutter(self):
        (self.out / 'attempt').mkdir()
        for selection in (None, [], [self.paths[0]] * 2, self.paths[1:],
                          ['clients/flutter/test/../startup_test.dart'],
                          ['clients/flutter/test/other_test.dart']):
            with self.subTest(selection=selection), patch.object(capture, 'run_flutter') as runner:
                with self.assertRaises(capture.AttemptInputError):
                    self.capture(selected=selection)
                runner.assert_not_called()

    def test_source_change_after_run_cannot_issue_result(self):
        self.verify.side_effect = [self.source, {**self.source, 'allowed_digest': 'other'}]
        with self.native(), self.assertRaisesRegex(capture.AttemptInputError, 'changed'):
            self.capture()
        self.assertTrue((self.out / 'attempt/stdout.jsonl').is_file())
        self.assertFalse((self.out / 'attempt/result.json').exists())

    def test_bad_protocol_cannot_issue_result(self):
        with self.native(malformed=True), self.assertRaises(capture.AttemptInfrastructureError):
            self.capture()
        self.assertFalse((self.out / 'attempt/result.json').exists())

    def test_timeout_cannot_issue_result(self):
        error = subprocess.TimeoutExpired(['flutter'], 5)
        with patch.object(capture, 'run_flutter', side_effect=error):
            with self.assertRaises(capture.AttemptInfrastructureError):
                self.capture()
        self.assertFalse((self.out / 'attempt/result.json').exists())
