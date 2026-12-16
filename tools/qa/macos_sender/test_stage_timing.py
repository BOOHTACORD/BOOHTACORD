import unittest

from .stage_timing import stage_timing


class StageTimingTests(unittest.TestCase):
    def test_existing_short_flows_keep_their_time_budgets(self):
        for functional, metadata, publish in ((False, False, 110), (False, True, 120), (True, False, 16)):
            timing = stage_timing(False, functional=functional, metadata=metadata)
            self.assertEqual(timing.publish_seconds, publish)
            self.assertEqual(timing.steady_seconds, 60)
            self.assertEqual(timing.observer_timeout_seconds, 185)

    def test_extended_window_keeps_publisher_alive_past_warmup_and_sampling(self):
        timing = stage_timing(True)
        self.assertEqual(timing.steady_seconds, 300)
        self.assertEqual(timing.publish_seconds, 360)
        self.assertGreater(timing.observer_timeout_seconds, timing.publish_seconds + 60)

    def test_extended_steady_case_cannot_mix_fault_and_lifecycle_budgets(self):
        for flag in ('functional', 'metadata', 'metadata_fault'):
            with self.assertRaises(ValueError):
                stage_timing(True, **{flag: True})
