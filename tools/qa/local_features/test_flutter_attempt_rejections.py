import unittest

from . import flutter_attempt
from .flutter_attempt_fixture import (
    ASSERTION, WRAPPER, FlutterAttemptFixture,
    done, event, failing, pilot_bytes, rows, start, terminal,
)


class FlutterAttemptRejectionTest(FlutterAttemptFixture, unittest.TestCase):
    def test_generic_infra_errors_fail_closed(self):
        cases = [([start(1, 'a'), event('error', testID=2, error=WRAPPER, isFailure=False), done(1), terminal(False)],
                  'generic infra error'),
                 ([start(1, 'a'), event('print', testID=2, message=ASSERTION), done(1), terminal(False)],
                  'generic infra error'),
                 ([start(1, 'a'), done(1, result='error'), terminal(False)], 'generic infra error'),
                 ([start(1, 'a'), event('error', testID=1, error=WRAPPER, isFailure=False), done(1), terminal(False)],
                  'generic infra error'),
                 ([event('weird')], 'unknown event')]
        for lines, message in cases:
            self.rejects(rows(lines), message, 1)

    def test_wrong_markers_fail_closed(self):
        wrapper_only = [start(1, 'a'), event('error', testID=1, error=WRAPPER, isFailure=False),
                        done(1, result='error'), terminal(False)]
        self.rejects(rows(wrapper_only), 'generic infra error', 1)
        markerless = [start(1, 'a'), event('print', testID=1, message='all quiet'),
                      event('error', testID=1, error=WRAPPER, isFailure=False), done(1, result='error'),
                      terminal(False)]
        self.rejects(rows(markerless), 'generic infra error', 1)
        wrong_summary = [start(1, 'a'), event('print', testID=1, message=ASSERTION),
                         event('error', testID=1, error='socket hang up', isFailure=False),
                         done(1, result='error'), terminal(False)]
        self.rejects(rows(wrong_summary), 'generic infra error', 1)

    def test_hidden_setup_failure_rejected(self):
        hidden_failure = [start(1, 'a'), done(1), start(2, '(setUpAll)'),
                          done(2, result='error', hidden=True), terminal(False)]
        self.rejects(rows(hidden_failure), 'hidden setup failure', 1)
        hidden_error = [start(1, 'a'), done(1), start(2, '(setUpAll)'),
                        event('error', testID=2, error='boom', isFailure=False), done(2, hidden=True),
                        terminal(True)]
        self.rejects(rows(hidden_error), 'generic infra error', 0)

    def test_missing_duplicate_unsettled_records(self):
        cases = [([start(1, 'a'), done(1)], 'missing terminal'),
                 ([start(1, 'a'), done(1), terminal(True), terminal(True)], 'duplicate terminal'),
                 ([start(1, 'a'), start(2, 'b'), done(1), terminal(True)], 'unsettled test record'),
                 ([start(1, 'a'), done(1), done(1), terminal(True)], 'terminal test identity'),
                 ([start(1, 'a'), done(2), terminal(True)], 'terminal test identity'),
                 ([start(1, 'a'), start(1, 'b'), done(1), terminal(True)], 'duplicate test identity')]
        for lines, message in cases:
            self.rejects(rows(lines), message, 0)

    def test_exit_status_rules(self):
        self.rejects(pilot_bytes(0), 'mismatch', 1, name='gm.jsonl')
        self.rejects(pilot_bytes(4), 'mismatch', 0, name='rm.jsonl')
        for code in [2, 255, True, -1]:
            self.rejects(pilot_bytes(4), 'invalid exit code', code)
        self.rejects(rows(failing(1, 'a') + [terminal(True)]), 'status inconsistent', 0)
        self.rejects(rows([start(1, 'a'), done(1), terminal(False)]), 'status inconsistent', 1)

    def test_duplicate_visible_names_rejected(self):
        duplicates = [start(1, 'same name'), done(1), start(2, 'same name'), done(2), terminal(True)]
        self.rejects(rows(duplicates), 'duplicate visible test name', 0)
        shared_hidden = [start(1, 'same name'), done(1), start(2, 'same name'), done(2, hidden=True),
                         terminal(True)]
        report = flutter_attempt.read_attempt(self.artifact(rows(shared_hidden), 'shared.jsonl'), 0)
        self.assertEqual(report['counts']['visible'], 1)


    def test_unrelated_json_array_and_late_record_rejected(self):
        unrelated = '[{"event":"unrelated.process","params":{}}]'
        self.rejects(rows([unrelated, start(1, 'a'), done(1), terminal(True)]), 'malformed', 0)
        late = [start(1, 'a'), done(1), terminal(True), event('group')]
        self.rejects(rows(late), 'event after terminal', 0)
