"""Replay evidence against explicit expectations without launching Flutter."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from . import flutter_attempt_capture as capture
from . import flutter_attempt_verify as verify
from .flutter_attempt_fixture import pilot_bytes


class SavedAttemptTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        (self.root / '.out').mkdir()
        self.executable = self.root / 'flutter'
        self.executable.touch()
        self.paths = ['clients/flutter/test/retry_test.dart']
        self.proof = {'app_sha': 'a' * 40, 'harness_sha': 'b' * 40}
        self.inputs = [self.proof['app_sha'], self.proof['harness_sha'], self.paths, self.paths, 'windows']
        self.folder = self.root / '.out' / 'saved'
        self.result = self.folder / 'result.json'

        def run(argv, **options):
            options['stdout'].write(pilot_bytes(0))

        with patch.object(capture, 'verify_attempt_source', return_value=self.proof), \
                patch.object(capture, 'run_flutter', side_effect=run):
            self.original = capture.capture_attempt(
                self.root, self.executable.as_posix(), *self.inputs, 'saved', 60,
            )
        source = patch.object(verify, 'verify_attempt_source', return_value=self.proof)
        self.verify_source = source.start()
        self.addCleanup(source.stop)

    def replay(self):
        return verify.verify_saved_attempt(self.root, 'saved', *self.inputs)

    def test_checks_saved_capture_without_running_flutter_or_rewriting_it(self):
        previous = {file: file.read_bytes() for file in self.folder.iterdir()}
        with patch.object(capture, 'run_flutter') as run:
            self.assertEqual(self.replay(), self.original)
            run.assert_not_called()
        self.verify_source.assert_called_once_with(self.root, *self.inputs[:3])
        self.assertEqual(previous, {file: file.read_bytes() for file in self.folder.iterdir()})

    def test_different_checkout_proof_invalidates_the_receipt(self):
        self.verify_source.return_value = {**self.proof, 'app_sha': 'c' * 40}
        with self.assertRaises(verify.AttemptVerificationError):
            self.replay()

    def test_duplicate_fields_and_excessive_size_are_rejected(self):
        saved = self.result.read_text(encoding='utf-8')
        for invalid in ('{"status":"RED",' + saved[1:], ' ' * verify.MAX_RESULT_BYTES + saved):
            with self.subTest(length=len(invalid)):
                self.result.write_text(invalid, encoding='utf-8')
                with self.assertRaises(verify.AttemptVerificationError):
                    self.replay()

    def test_changed_stdout_digest_invalidates_a_still_parseable_artifact(self):
        with (self.folder / 'stdout.jsonl').open('ab') as stream:
            stream.write(b'\n')
        with self.assertRaises(verify.AttemptVerificationError):
            self.replay()

    def test_boolean_cannot_replace_integer_outcome_count(self):
        self.original['evidence']['counts']['failed'] = False
        self.result.write_text(json.dumps(self.original), encoding='utf-8')
        with self.assertRaises(verify.AttemptVerificationError):
            self.replay()

    def test_old_receipt_still_requires_matching_artifacts(self):
        self.original.pop('scope')
        self.original['schema'] = 'flutter-attempt-capture/v1'
        self.result.write_text(json.dumps(self.original), encoding='utf-8')
        self.assertEqual(self.replay(), self.original)

    def test_artifact_references_are_fixed(self):
        changed = json.loads(self.result.read_bytes())
        changed['scope']['artifacts']['machine'] = 'other.jsonl'
        self.result.write_text(json.dumps(changed), encoding='utf-8')
        with self.assertRaises(verify.AttemptVerificationError):
            self.replay()

    def test_incomplete_attempt_or_unsafe_destination_cannot_be_read(self):
        (self.folder / 'stderr.log').unlink()
        for name in ('saved', '../saved', '/saved'):
            with self.subTest(name=name), self.assertRaises(verify.AttemptVerificationError):
                verify.verify_saved_attempt(self.root, name, *self.inputs)
