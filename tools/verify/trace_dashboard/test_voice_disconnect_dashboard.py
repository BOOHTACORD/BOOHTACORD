"""Voice disconnect outcomes use a bounded, explicitly global sampled view."""
from tools.verify.trace_dashboard.fixture import DashboardFixture


class VoiceDisconnectDashboardTest(DashboardFixture):
    def test_voice_disconnect_panel_selects_only_bounded_relay_attributes(self):
        panel = self.panels[71]
        query = panel['targets'][0]['query']
        self.assertIn('GLOBAL', panel['title'])
        self.assertIn('name = "voice.disconnect"', query)
        self.assertEqual(query.split('| select(', 1)[1],
                         '.client.platform,.voice.disconnect.reason,.voice.disconnect.source,.voice.reconnect_allowed)')
        for field in ('client.platform', 'voice.disconnect.reason', 'voice.disconnect.source',
                      'voice.reconnect_allowed'):
            self.assertIn('.' + field, query)
        for forbidden in ('user', 'session', 'lease', 'room', 'message', 'device'):
            self.assertNotIn(forbidden, query)
        self.assertIn('not exact counts', panel['description'])
        self.assertIn('voluntary', panel['description'])
        self.assertIn('local', panel['description'])
        self.assertIn('server', panel['description'])
        self.assertIn('transport', panel['description'])
        self.assertIn('unknown, never a measured zero', panel['description'])
        self.assertIn('Dashboard filters do not apply', panel['description'])
        self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'unknown')
        order = next(t for t in panel['transformations'] if t['id'] == 'organize')['options']
        self.assertLess(order['indexByName']['client.platform'], order['indexByName']['Span ID'])
        self.assertLess(order['indexByName']['voice.disconnect.reason'], order['indexByName']['Span ID'])
        self.assertLess(order['indexByName']['voice.disconnect.source'], order['indexByName']['Span ID'])
        self.assertLess(order['indexByName']['voice.reconnect_allowed'], order['indexByName']['Span ID'])
        self.assertTrue(order['excludeByName']['Trace Name'])
