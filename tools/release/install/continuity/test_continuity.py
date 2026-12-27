"""Regression coverage for a call spanning the application switch."""
import copy
import unittest
from unittest.mock import Mock, patch

from .. import timings
from .watch import Watch, participants
from .plan import compatible
from .switch import switch


class ContinuityTests(unittest.TestCase):
    def test_signed_inventory_gate(self):
        manifest = {'compatibility': {'migrations': {'001': 'digest'}, 'topology_sha256': 'x'}}
        self.assertTrue(compatible(manifest, copy.deepcopy(manifest)))
        for value in (None, {}, {'compatibility': {}},
                      {'compatibility': {'migrations': {'002': 'digest'}, 'topology_sha256': 'x'}}):
            self.assertFalse(compatible(value, manifest))

    def test_same_count_different_session_or_disconnected_is_loss(self):
        endpoint = Mock()
        endpoint.rooms.return_value = [{'name': 'voice:private', 'sid': 'room'}]
        endpoint.people.return_value = [{'state': 'ACTIVE', 'sid': 'first'}]
        watch = Watch(lambda: participants(endpoint))
        watch.sample()
        for row in ([], [{'state': 'ACTIVE', 'sid': 'other'}], [{'state': 'DISCONNECTED', 'sid': 'first'}]):
            endpoint.people.return_value = row
            with self.assertRaisesRegex(ValueError, 'continuity'):
                watch.sample()

    def test_intermediate_loss_fails_even_when_final_sample_recovers(self):
        from threading import Event
        sampled = Event()
        def sample():
            if watch.samples == 1:
                sampled.set()
                return set()
            return {('room', 'sid')}
        watch = Watch(sample, interval=0.01)
        with self.assertRaisesRegex(ValueError, 'continuity'):
            with watch:
                self.assertTrue(sampled.wait(2))

    def test_monitor_failure_and_idle_are_not_active_pass(self):
        with self.assertRaisesRegex(ValueError, 'continuity'):
            with Watch(Mock(side_effect=TimeoutError('private'))):
                self.fail('probe error should block rollout')
        with Watch(set) as watch:
            pass
        self.assertEqual('IDLE', watch.receipt()['status'])

    def test_switch_only_starts_application_services(self):
        calls = []
        with patch('tools.release.install.continuity.switch.subprocess.run',
                   side_effect=lambda args, **kw: calls.append(args)):
            switch(['docker', 'compose'], True)
        self.assertEqual([['docker', 'compose', 'up', '-d', '--no-deps', '--no-build',
                           'join-sound-processor', 'api', 'web']], calls)

    def test_receipt_rejects_missing_or_misrepresented_voice_proof(self):
        with Watch(lambda: {('room', 'first')}) as watch:
            watch.sample()
        result = timings.continuous([10, 11, 12, 13], watch.receipt())
        self.assertEqual(result, timings.validate(result))
        self.assertNotIn('first', str(result))
        self.assertNotIn('maintenance_seconds', result['durations'])
        for delta in ({'status': 'IDLE'}, {'samples': 1}, {'participants': False}, {'sid': 'private'}):
            corrupted = copy.deepcopy(result)
            corrupted['voice'].update(delta)
            with self.assertRaises(ValueError):
                timings.validate(corrupted)
