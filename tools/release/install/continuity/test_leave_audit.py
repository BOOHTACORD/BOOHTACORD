"""Bounded database protocol used by the private release observer."""
import unittest
from unittest.mock import patch

from . import leave_audit as audit
from . import test_departures as fixtures
from .outcome import VoiceFailure


class AuditTests(unittest.TestCase):
    def setUp(self):
        self.reader = audit.LeaveAudit()

    def test_bounded_read_only_queries_never_put_keys_in_process_arguments(self):
        inputs = []

        def execute(argv, seconds, *, stdin, capture_limit):
            self.assertNotIn(fixtures.PROOF, str(argv))
            self.assertIn('default_transaction_read_only=on', str(argv))
            self.assertIn('statement_timeout=900', str(argv))
            self.assertEqual(seconds, 2)
            inputs.append(stdin.read().decode())
            return {32: b'9\n', 1280: b'1\n'}[capture_limit]
        with patch('tools.release.install.observation.container', return_value='postgres'), \
                patch.object(audit, 'execute', execute):
            self.assertEqual(self.reader.floor(), 9)
            self.assertEqual(self.reader.matches(9, {fixtures.PROOF}), {fixtures.PROOF})
        for token in ('id > 9', '4096', '30 seconds', 'VOICE_LEASE_RELEASED', fixtures.PROOF):
            self.assertIn(token, inputs[1])

    def test_invalid_key_or_cursor_never_executes(self):
        with patch.object(self.reader, '_query') as query:
            for cursor, keys in [(True, {fixtures.PROOF}), (-1, {fixtures.PROOF}), (2**63, {fixtures.PROOF}),
                                 (4, set()), (4, {str(i).zfill(64) for i in range(257)}), (4, {"a'" * 32})]:
                with self.assertRaises(ValueError):
                    self.reader.matches(cursor, keys)
            query.assert_not_called()

    def test_rejects_malformed_rows_and_cursor(self):
        with patch('tools.release.install.observation.container', return_value='postgres'), \
                patch.object(self.reader, '_query') as query:
            for rows in ([], ['1', '2'], ['x'], ['-1'], [str(2**63)]):
                query.return_value = rows
                with self.assertRaises(ValueError):
                    self.reader.floor()
            for rows in (['0'], ['2'], ['1', '1'], [''], ['-1']):
                query.return_value = rows
                with self.assertRaises(ValueError):
                    self.reader.matches(1, {fixtures.PROOF})

    def test_expired_departure_remains_unexplained(self):
        t = fixtures.Fixture()
        t.db.matches.return_value = {fixtures.PROOF}
        with patch('tools.release.install.continuity.departures.monotonic', return_value=0):
            t.missing()
        with patch('tools.release.install.continuity.departures.monotonic', return_value=31):
            with self.assertRaisesRegex(VoiceFailure, 'missing'):
                t.watch.receipt()

    def test_only_the_unexplained_loss_is_counted(self):
        t = fixtures.Fixture()
        t.db.matches.return_value = {fixtures.PROOF}
        t.endpoint.people.return_value.append(dict(t.person, sid='PA_other'))
        t.watch.sample()
        t.missing()
        with self.assertRaisesRegex(VoiceFailure, 'missing') as error:
            t.watch.receipt()
        self.assertEqual(error.exception.affected, 1)
