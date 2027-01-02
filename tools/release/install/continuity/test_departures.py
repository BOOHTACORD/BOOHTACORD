"""Exercise late, independent confirmation of actual RoomService departures."""
import hashlib
import unittest
from unittest.mock import Mock, patch

from . import switch
from .outcome import VoiceFailure


CHANNEL = '12345678-1234-4234-8234-123456789012'
LEASE = '22345678-1234-4234-8234-123456789012'
SID = 'PA_testSession'
PROOF = hashlib.sha256(f'v1:{LEASE}:{CHANNEL}:{SID}'.encode()).hexdigest()


class Fixture:
    def __init__(self):
        self.db = Mock()
        self.db.floor.return_value = 41
        self.db.matches.return_value = set()
        self.endpoint = Mock()
        self.endpoint.rooms.return_value = [{'name': 'voice:' + CHANNEL, 'sid': 'RM_private'}]
        self.person = {'state': 'ACTIVE', 'identity': 'voice-lease:' + LEASE, 'sid': SID}
        self.endpoint.people.return_value = [self.person]
        self.watch = switch.session_watch(self.endpoint, self.db)
        self.watch.sample()

    def missing(self):
        self.endpoint.people.return_value = []
        self.watch.sample()


class ExitTests(unittest.TestCase):
    def setUp(self):
        self.target = Fixture()

    def test_confirmed_leave_only_applies_to_one_observed_session(self):
        self.target.db.matches.return_value = {PROOF}
        self.target.missing()
        self.target.watch.begin_switch()
        self.target.db.matches.assert_called_with(41, {PROOF})
        self.assertEqual(self.target.watch.receipt()['confirmed_exits'], {'before_switch': 1})
        self.target.endpoint.people.return_value = [dict(self.target.person, sid='PA_successor')]
        self.target.watch.sample()
        self.target.missing()
        with self.assertRaisesRegex(VoiceFailure, 'during_switch_missing'):
            self.target.watch.receipt()

    def test_before_switch_unknown_loss_stops_the_command(self):
        self.target.missing()
        with patch.object(switch, 'switch') as apply:
            with self.assertRaisesRegex(VoiceFailure, 'before_switch_missing') as error:
                switch.observed_switch(self.target.watch, [], False)
            apply.assert_not_called()
        self.assertEqual(error.exception.switch_status, 'not_started')
        with self.assertRaises(VoiceFailure):
            self.target.watch.receipt()

    def test_confirmation_may_arrive_after_barrier_release(self):
        for phase in ('during_switch', 'after_switch'):
            with self.subTest(phase=phase):
                self.target = Fixture()
                self.target.watch.begin_switch()
                self.target.watch.phase = phase
                self.target.missing()
                self.target.watch.check()
                self.target.watch.phase = 'after_switch'
                self.target.db.matches.return_value = {PROOF}
                self.target.watch.sample()
                value = self.target.watch.receipt()
                self.assertEqual(value['confirmed_exits'], {phase: 1})
                self.assertNotIn(SID, str(value))
                self.assertNotIn(PROOF, str(value))

    def test_read_failure_while_command_finishes_preserves_both_facts(self):
        def observe(*_):
            self.target.endpoint.rooms.side_effect = TimeoutError('private-canary')
            with self.assertRaises(VoiceFailure):
                self.target.watch.sample()
        with patch.object(switch, 'switch', side_effect=observe):
            with self.assertRaisesRegex(VoiceFailure, 'during_switch_unavailable') as error:
                switch.observed_switch(self.target.watch, [], False)
        self.assertEqual(error.exception.switch_status, 'completed')
        self.assertNotIn('private-canary', str(error.exception))

    def test_no_proof_when_bindings_are_missing_or_reused(self):
        self.target.watch.begin_switch()
        self.target.missing()
        self.target.endpoint.people.return_value = [self.target.person]
        with self.assertRaisesRegex(VoiceFailure, 'missing'):
            self.target.watch.sample()

    def test_failed_query_is_not_an_exit(self):
        self.target.watch.begin_switch()
        self.target.watch.phase = 'after_switch'
        self.target.missing()
        self.target.db.matches.side_effect = OSError('private-canary')
        with self.assertRaisesRegex(VoiceFailure, 'after_switch_unavailable') as error:
            self.target.watch.receipt()
        self.assertEqual(error.exception.affected, 1)
        self.assertNotIn('private-canary', str(error.exception))
