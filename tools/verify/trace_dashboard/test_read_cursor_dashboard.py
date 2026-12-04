"""Read-cursor 404s must be bounded and separate from server failures."""
from tools.verify.trace_dashboard.fixture import DashboardFixture


class ReadCursorDashboardTest(DashboardFixture):
    def test_unavailable_cursor_rate_is_global_and_never_fabricates_zero(self):
        panel = self.panels[66]
        self.assertIn('GLOBAL', panel['title'])
        self.assertEqual(panel['datasource']['uid'], 'boohtacord_metrics')
        expression = panel['targets'][0]['expr']
        self.assertIn('boohtacord_read_cursor_unavailable_total', expression)
        self.assertNotIn('vector(0)', expression)
        self.assertNotIn('${user', expression)
        self.assertNotIn('${session', expression)
        self.assertIn('unknown', panel['fieldConfig']['defaults']['noValue'])
        self.assertIn('not all 404', panel['description'])
