import unittest
from unittest.mock import patch

from . import observations


class DeploymentObservations(unittest.TestCase):
    def test_audio_confirmation_must_follow_replacement_inside_window(self):
        proof = dict(audioResumed=True, reconnectMs=3040, audioConfirmedMs=3390)
        self.assertEqual(observations.reconnect(proof, 5000), {
            'reconnect_ms': 3040, 'audio_confirmed_ms': 3390, 'reconnect_clock': 'monotonic',
        })
        for changes in (dict(audioConfirmedMs=None), dict(audioConfirmedMs=True),
                        dict(audioConfirmedMs=3039), dict(audioConfirmedMs=5100),
                        dict(reconnectMs=False), dict(audioResumed=False)):
            with self.assertRaises(RuntimeError):
                observations.reconnect({**proof, **changes}, 5000)

    def test_one_full_room_is_explicit_and_never_full_deployment(self):
        from .plan import build_plan, PlanError, DIAGNOSTIC_ACCEPTANCE_MARKER
        from .test_plan import accounts, rooms
        plan = build_plan(accounts(20), rooms(1), profile="room-20")
        self.assertEqual((len(plan.rooms), plan.reconnect_viewer_ordinal), (1, 20))
        self.assertEqual(plan.acceptance_marker, DIAGNOSTIC_ACCEPTANCE_MARKER)
        for size, count, profile in [(19, 1, "room-20"), (20, 5, "room-20"), (20, 1, "diagnostic")]:
            with self.assertRaises(PlanError):
                build_plan(accounts(size), rooms(count), profile=profile)
        series = dict(joinMs=[1] * 20, textReadbackMs=[8], dmReadbackMs=[9], textWsMs=[7], dmWsMs=[2])
        self.assertEqual(observations.latency(series, 20, True, 1)['dm_readback_p95_ms'], 9)
        with self.assertRaises(RuntimeError):
            observations.latency(series, 20, True)

    def test_nearest_rank_per_series_not_across_actors_and_messages(self):
        data = dict(joinMs=list(range(20, 0, -1)), textReadbackMs=[1, 8, 2, 1, 3],
                    dmReadbackMs=[5, 6, 7, 8, 9], textWsMs=[3] * 5, dmWsMs=[4] * 5)
        self.assertEqual(observations.latency(data, 20, True), {
            'join_p95_ms': 19, 'text_readback_p95_ms': 8, 'dm_readback_p95_ms': 9,
            'text_ws_p95_ms': 3, 'dm_ws_p95_ms': 4,
        })
        for key in ('textWsMs', 'dmWsMs'):
            with self.assertRaises(RuntimeError):
                observations.latency({**data, key: [1] * 4}, 20, True)
        self.assertEqual(observations.latency({'joinMs': [0] * 10}, 10, False), {'join_p95_ms': 0})

    def test_incomplete_or_unusable_samples_cannot_pass(self):
        for samples in ([], [0] * 9, [1] * 11, [True] * 10, [-1] * 10, [2.5] * 10):
            with self.assertRaises(RuntimeError):
                observations.latency({'joinMs': samples}, 10, False)
        with self.assertRaises(RuntimeError):
            observations.latency({'joinMs': [1] * 10}, 10, True)

    def test_lease_audit_requires_real_history_and_zero_active_rows(self):
        with patch.object(observations, 'query', return_value='10|0'):
            self.assertEqual(observations.released(object(), 10), 0)
        for sample in ['10|1', '0|0', '9|0', '']:
            with patch.object(observations, 'query', return_value=sample), self.assertRaises(RuntimeError):
                observations.released(object(), 10)
