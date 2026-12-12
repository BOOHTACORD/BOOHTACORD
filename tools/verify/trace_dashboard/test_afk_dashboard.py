"""AFK lease transitions must not be presented as confirmed user arrival."""
from tools.verify.trace_dashboard.fixture import DashboardFixture


class AFKDashboardTest(DashboardFixture):
    def test_afk_transition_rate_is_global_and_has_no_user_labels(self):
        panel = self.panels[68]
        self.assertIn('GLOBAL', panel['title'])
        self.assertEqual(panel['datasource']['uid'], 'boohtacord_metrics')
        expression = panel['targets'][0]['expr']
        self.assertIn('boohtacord_voice_afk_transitions_total', expression)
        self.assertIn('outcome', expression)
        self.assertNotIn('vector(0)', expression)
        self.assertNotIn('${user', expression)
        self.assertIn('not arrival', panel['description'])
        self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'unknown')
