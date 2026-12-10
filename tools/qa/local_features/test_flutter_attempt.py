import hashlib
import json
import unittest

from . import flutter_attempt
from .flutter_attempt_fixture import (
    ASSERTION, NAMES, WRAPPER, FlutterAttemptFixture, digest, digests,
    done, event, pilot_bytes, rows, start, terminal,
)


class FlutterAttemptEvidenceTest(FlutterAttemptFixture, unittest.TestCase):
    def test_real_protocol_red_and_green(self):
        red = pilot_bytes(4)
        report = flutter_attempt.read_attempt(self.artifact(red, 'red.jsonl'), 1)
        self.assertEqual(report['counts'], {'total': 9, 'hidden': 2, 'visible': 7, 'executed': 7,
                                            'failed': 4, 'passed': 3, 'skipped': 0})
        self.assertEqual((report['success'], report['exit_code'], report['elapsed_ms']), (False, 1, 4321))
        self.assertEqual(report['artifact_sha256'], hashlib.sha256(red).hexdigest())
        self.assertEqual(digests(report), {digest(name): 'failed' if index < 4 else 'passed'
                                           for index, name in enumerate(NAMES)})
        green = pilot_bytes(0)
        report = flutter_attempt.read_attempt(self.artifact(green, 'green.jsonl'), 0)
        self.assertEqual(report['counts'], {'total': 9, 'hidden': 2, 'visible': 7, 'executed': 7,
                                            'failed': 0, 'passed': 7, 'skipped': 0})
        self.assertEqual((report['success'], report['exit_code']), (True, 0))
        self.assertEqual(report['artifact_sha256'], hashlib.sha256(green).hexdigest())
        self.assertTrue(set(digests(report).values()) <= set(flutter_attempt.OUTCOMES))

    def test_bom_blank_lines_and_preamble_tolerated(self):
        plain = flutter_attempt.read_attempt(self.artifact(pilot_bytes(4), 'plain.jsonl'), 1)
        bom = flutter_attempt.read_attempt(self.artifact(b'\xef\xbb\xbf' + pilot_bytes(4), 'bom.jsonl'), 1)
        self.assertEqual((bom['tests'], bom['counts']), (plain['tests'], plain['counts']))
        self.assertNotEqual(bom['artifact_sha256'], plain['artifact_sha256'])
        self.assertEqual(flutter_attempt.read_attempt(self.artifact(pilot_bytes(4, blank=False), 'nb.jsonl'), 1)['counts'],
                         plain['counts'])
        self.rejects(pilot_bytes(4) + b'{"type": broken\n', 'malformed', 1, name='tail.jsonl')
        self.rejects(b'{"type": broken\n' + pilot_bytes(4), 'malformed', 1, name='head.jsonl')

    def test_native_assertion_paths_accepted(self):
        native = [start(1, 'a'), event('error', testID=1, error={'message': WRAPPER}, isFailure=True),
                  done(1, result='error'), terminal(False)]
        string_payload = [start(1, 'a'), event('print', testID=1, message=ASSERTION),
                          event('error', testID=1, error=WRAPPER, isFailure=False), done(1, result='error'),
                          terminal(False)]
        for name, lines in [('native.jsonl', native), ('string.jsonl', string_payload)]:
            report = flutter_attempt.read_attempt(self.artifact(rows(lines), name), 1)
            self.assertEqual(digests(report), {digest('a'): 'failed'})

    def test_stable_identity_across_order_and_ids(self):
        original = flutter_attempt.read_attempt(self.artifact(pilot_bytes(4), 'a.jsonl'), 1)
        self.assertEqual(original, flutter_attempt.read_attempt(self.artifact(pilot_bytes(4), 'b.jsonl'), 1))
        variant = flutter_attempt.read_attempt(self.artifact(pilot_bytes(4, first=100, reversed_blocks=True), 'c.jsonl'), 1)
        self.assertEqual((variant['tests'], variant['counts'], variant['success'], variant['elapsed_ms']),
                         (original['tests'], original['counts'], original['success'], original['elapsed_ms']))
        self.assertNotEqual(variant['artifact_sha256'], original['artifact_sha256'])

    def test_output_redaction_and_bounds(self):
        report = flutter_attempt.read_attempt(self.artifact(pilot_bytes(4), 'r.jsonl'), 1)
        serialized = json.dumps(report)
        for leaked in NAMES + ['(setUpAll)', WRAPPER, 'Expected:', 'Actual:', 'Building test', 'r.jsonl', 'private-vm-uri',
                               str(self.directory)]:
            self.assertNotIn(leaked, serialized)
        self.rejects(rows(['{"type": "done", "success": true, "time": 1}']) + b'x' * 4096, 'size bound', 0,
                     name='big.jsonl', max_bytes=64)
        self.rejects(pilot_bytes(4), 'invalid size bound', 1, max_bytes=0)
        with self.assertRaisesRegex(flutter_attempt.FlutterAttemptError, 'unreadable'):
            flutter_attempt.read_attempt(self.directory / 'missing.jsonl', 1)

    def test_skipped_and_hidden_tests_stay_separate(self):
        lines = [start(1, 'a'), done(1), start(2, 'b'), done(2, skipped=True),
                 start(3, 'c'), done(3, hidden=True), terminal(True)]
        report = flutter_attempt.read_attempt(self.artifact(rows(lines), 'mixed.jsonl'), 0)
        self.assertEqual(report['counts'], {'total': 3, 'hidden': 1, 'visible': 2, 'executed': 1,
                                            'passed': 1, 'failed': 0, 'skipped': 1})
        self.assertEqual(digests(report), {digest('a'): 'passed', digest('b'): 'skipped'})
        only_skipped = [start(1, 'a'), done(1, skipped=True), terminal(True)]
        self.rejects(rows(only_skipped), 'no visible executed', 0)
