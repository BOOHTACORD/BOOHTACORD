"""Race regressions at the boundary between the SFU observer and the command."""
from concurrent.futures import ThreadPoolExecutor
from threading import Event
import traceback
import unittest
from unittest.mock import patch

from . import switch, test_departures as fixtures
from .outcome import VoiceFailure


class BoundaryTests(unittest.TestCase):
    def setUp(self):
        self.target = fixtures.Fixture()
        self.watch = self.target.watch
        self.db = self.target.db

    def test_floor_precedes_first_participant_read(self):
        order = []
        self.db.floor.side_effect = lambda: order.append('cursor') or 41
        self.target.endpoint.people.side_effect = lambda _: order.append('people') or [self.target.person]
        switch.session_watch(self.target.endpoint, self.db).sample()
        self.assertEqual(order, ['cursor', 'people'])

    def test_recreated_room_cannot_replay_a_consumed_proof(self):
        self.db.matches.return_value = {fixtures.PROOF}
        self.target.missing()
        self.watch.begin_switch()
        room = self.target.endpoint.rooms.return_value[0]
        self.target.endpoint.rooms.return_value = [dict(room, sid='RM_second')]
        self.target.endpoint.people.return_value = [self.target.person]
        self.watch.sample()
        self.target.missing()
        with self.assertRaisesRegex(VoiceFailure, 'during_switch_missing'):
            self.watch.receipt()

    def test_inflight_read_blocks_switch_and_keeps_its_original_phase(self):
        sampled, release, started, ran = (Event() for _ in range(4))

        def pause():
            snapshot = self.watch.snapshot()
            sampled.set()
            release.wait(5)
            return snapshot

        def attempt():
            started.set()
            switch.observed_switch(self.watch, [], False)
        self.watch.read = pause
        with ThreadPoolExecutor(2) as pool, patch.object(switch, 'switch', lambda *_: ran.set()):
            read = pool.submit(self.target.missing)
            self.assertTrue(sampled.wait(2))
            command = pool.submit(attempt)
            try:
                self.assertTrue(started.wait(2))
                self.assertFalse(ran.wait(.1))
            finally:
                release.set()
            read.result(2)
            with self.assertRaisesRegex(VoiceFailure, 'before_switch_missing'):
                command.result(2)
            self.assertFalse(ran.is_set())

    def test_broken_command_preserves_pending_loss(self):
        def broken(*_):
            self.target.missing()
            raise RuntimeError('private-canary')
        with patch.object(switch, 'switch', side_effect=broken):
            with self.assertRaisesRegex(VoiceFailure, 'during_switch_missing') as error:
                switch.observed_switch(self.watch, [], False)
        self.assertEqual(error.exception.switch_status, 'unknown')

    def test_progress_error_does_not_hide_loss_in_background(self):
        with self.assertRaisesRegex(VoiceFailure, 'after_switch_missing') as error:
            with self.watch:
                with patch.object(switch, 'switch'):
                    switch.observed_switch(self.watch, [], False)
                self.target.endpoint.people.return_value = []
                self.watch.require_progress(self.watch.samples)
                raise RuntimeError('private-canary')
        self.assertEqual(error.exception.switch_status, 'completed')

    def test_background_read_waits_for_barrier_before_settling(self):
        self.watch.interval = .01
        with self.watch:
            self.watch.begin_switch()
            self.target.endpoint.people.return_value = []
            for _ in range(2):
                self.watch.require_progress(self.watch.samples)
            self.db.matches.assert_not_called()
            self.db.matches.return_value = {fixtures.PROOF}
        self.assertEqual(self.watch.receipt()['confirmed_exits'], {'during_switch': 1})

    def test_failed_audit_redacts_chained_error(self):
        self.target.missing()
        self.db.matches.side_effect = TimeoutError('private-canary')
        try:
            self.watch.receipt()
        except VoiceFailure:
            self.assertNotIn('private-canary', traceback.format_exc())
        else:
            self.fail('unexpected success')

    def test_timeout_after_command_still_reports_completed(self):
        with patch.object(self.watch, 'lock') as held:
            held.acquire.return_value = False
            self.watch.phase = 'during_switch'
            with self.assertRaisesRegex(VoiceFailure, 'during_switch_unavailable') as error:
                self.watch.finish_switch()
            held.acquire.assert_called_once_with(timeout=6)
        self.assertEqual(error.exception.switch_status, 'completed')
