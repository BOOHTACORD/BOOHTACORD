import unittest

from .presentation import assess


def sample(index):
    return dict(repeat=index, warmup_seconds=30, network='wired', width=1920, height=1080,
                presented_per_second=[59] * 300, latency_ms=[250] * 300, max_freeze_ms=500)


class PresentationTests(unittest.TestCase):
    def test_boundaries_and_tail(self):
        samples = [sample(n) for n in (1, 2, 3)]
        self.assertTrue(assess(samples)['within_limits'])
        for changes in (dict(max_freeze_ms=501), dict(latency_ms=[249]*284 + [251]*16),
                        dict(presented_per_second=[60]*285 + [54]*15),
                        dict(presented_per_second=[58]*300)):
            self.assertFalse(assess([*samples[:2], dict(samples[2], **changes)])['within_limits'])

    def test_independent_complete_presented_intervals_only(self):
        for changes in (dict(repeat=1), dict(warmup_seconds=0), dict(network='wifi'),
                        dict(width=1280), dict(presented_per_second=[60]*299),
                        dict(latency_ms=[float('nan')]*300), dict(max_freeze_ms=None)):
            with self.assertRaises(ValueError):
                assess([sample(1), sample(2), dict(sample(3), **changes)])
        with self.assertRaises(ValueError):
            assess([sample(1)])
        decoded = sample(3)
        decoded['decoded_per_second'] = decoded.pop('presented_per_second')
        with self.assertRaises(ValueError):
            assess([sample(1), sample(2), decoded])
