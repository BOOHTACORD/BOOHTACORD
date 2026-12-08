"""Volume preference outcomes use a bounded, explicitly global sampled view."""
from tools.verify.trace_dashboard.fixture import DashboardFixture


class VolumePreferenceDashboardTest(DashboardFixture):
    def test_volume_preference_panel_selects_only_bounded_relay_attributes(self):
        panel = self.panels[72]
        query = panel['targets'][0]['query']
        self.assertIn('GLOBAL', panel['title'])
        self.assertIn('name = "voice.volume.preference"', query)
        # Incomplete observations (platform stored without a valid outcome)
        # must never reach the table: the closed outcome vocabulary is
        # enforced as an exact scoped predicate before the projection.
        self.assertIn('span.volume_preference_apply =~ "^(success|fallback|error)$"', query)
        self.assertLess(query.index('span.volume_preference_apply'), query.index('| select('))
        self.assertEqual(query.split('| select(', 1)[1], '.client.platform,.volume_preference_apply)')
        for field in ('client.platform', 'volume_preference_apply'):
            self.assertIn('.' + field, query)
        for forbidden in ('account', 'participant', 'room', 'device', 'user', 'session', 'lease'):
            self.assertNotIn(forbidden, query)
        self.assertIn('not exact counts', panel['description'])
        self.assertIn('success', panel['description'])
        self.assertIn('fallback', panel['description'])
        self.assertIn('error', panel['description'])
        self.assertIn('per outcome within a five-second window', panel['description'])
        self.assertIn('unknown, never a measured zero', panel['description'])
        self.assertIn('incomplete observation', panel['description'])
        self.assertIn('yields no row and the panel stays unknown', panel['description'])
        self.assertIn('Dashboard filters do not apply', panel['description'])
        self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'unknown')
        order = next(t for t in panel['transformations'] if t['id'] == 'organize')['options']
        self.assertLess(order['indexByName']['client.platform'], order['indexByName']['Span ID'])
        self.assertLess(order['indexByName']['volume_preference_apply'], order['indexByName']['Span ID'])
        self.assertTrue(order['excludeByName']['Trace Name'])