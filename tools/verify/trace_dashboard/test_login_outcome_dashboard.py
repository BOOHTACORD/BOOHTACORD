"""Pre-login HTTP outcomes and issued-session spans have different identities."""
from tools.verify.trace_dashboard.fixture import DashboardFixture


class LoginOutcomeDashboardTest(DashboardFixture):
    def test_login_views_belong_to_collapsed_technical_history(self):
        row = self.panels[29]
        self.assertTrue(row['collapsed'])
        for panel_id in (81, 82):
            self.assertIn(panel_id, [panel['id'] for panel in row['panels']])
            self.assertEqual(self.panels[panel_id]['datasource']['uid'], 'boohtacord_tempo')
            self.assertEqual(self.panels[panel_id]['targets'][0]['tableType'], 'spans')
            self.assertIn('unknown', self.panels[panel_id]['fieldConfig']['defaults']['noValue'])

    def test_prelogin_http_events_are_global_and_do_not_project_identity(self):
        panel = self.panels[81]
        query = panel['targets'][0]['query']
        self.assertIn('GLOBAL', panel['title'])
        self.assertIn('POST /api/v1/auth/login', query)
        for name in ('app.auth.signed_in', 'app.auth.signed_in.rejected', 'app.auth.signed_in.failed'):
            self.assertIn(f'event:name = "{name}"', query)
        for variable in ('user', 'session', 'visit', 'flow'):
            self.assertNotIn('${' + variable + ':regex}', query)
        self.assertIn('span.http.response.status_code', query)
        self.assertNotIn('span.user.id', query)
        self.assertNotIn('span.session.id', query)
        order = panel['transformations'][0]['options']['indexByName']
        self.assertLess(order['http.response.status_code'], order['Span ID'])

    def test_selected_identity_only_matches_successful_service_spans(self):
        panel = self.panels[82]
        query = panel['targets'][0]['query']
        self.assertIn('name = "auth.login.server"', query)
        for variable, identity in (('user', 'user.id'), ('session', 'session.id')):
            self.assertIn('`' + '${' + variable + ':regex}' + '` = ".*"', query)
            self.assertIn('.app.flow.outcome = "success" && span.' + identity + ' != nil', query)
        projection = query.split('| select(', 1)[1]
        for field in ('app.flow.outcome', 'app.flow.reason', 'user.id', 'session.id'):
            self.assertIn(field, projection)
        self.assertNotIn('span.user.name', projection)
        self.assertNotIn('http.response.status_code', projection)
        order = panel['transformations'][0]['options']['indexByName']
        self.assertLess(order['Span ID'], order['user.id'])
