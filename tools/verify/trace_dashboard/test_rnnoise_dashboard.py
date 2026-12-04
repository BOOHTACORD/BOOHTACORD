"""RNNoise diagnostics use a bounded, explicitly global sampled view."""
from tools.verify.trace_dashboard.fixture import DashboardFixture


class RnnoiseDashboardTest(DashboardFixture):
    def test_rnnoise_panel_selects_only_bounded_sample_attributes(self):
        panel = self.panels[69]
        query = panel['targets'][0]['query']
        self.assertIn('GLOBAL', panel['title'])
        self.assertIn('name = "voice.audio.sample"', query)
        self.assertIn('.noise.engine = "rnnoise"', query)
        self.assertIn('.client.platform', query)
        self.assertIn('.noise.fallback_frames', query)
        for field in ('status', 'reason', 'processed', 'underrun', 'overrun', 'processor_error'):
            self.assertIn('.noise.' + field, query)
        self.assertIn('not exact counts', panel['description'])
        self.assertIn('not proof of audible audio', panel['description'])
        self.assertIn('Dashboard filters do not apply', panel['description'])
        order = next(t for t in panel['transformations'] if t['id'] == 'organize')['options']
        self.assertLess(order['indexByName']['noise.status'], order['indexByName']['Span ID'])
        self.assertLess(order['indexByName']['noise.reason'], order['indexByName']['Span ID'])
        self.assertTrue(order['excludeByName']['Trace Name'])
