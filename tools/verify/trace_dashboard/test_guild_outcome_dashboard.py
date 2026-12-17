"""Server-side guild outcomes retain scope and avoid ambiguous event projection."""
from tools.verify.trace_dashboard.fixture import DashboardFixture


EVENTS = {
    78: 'app.guild.name.updated',
    79: 'app.guild.welcome_settings.updated',
    80: 'app.guild.afk_settings.updated',
}


class GuildOutcomeDashboardTest(DashboardFixture):
    def test_scoped_panels_are_available_in_the_existing_technical_row(self):
        row = self.panels[29]
        self.assertTrue(row['collapsed'])
        for panel_id in EVENTS:
            self.assertIn(panel_id, [panel['id'] for panel in row['panels']])
            self.assertNotIn(panel_id, [panel['id'] for panel in self.dashboard['panels']])

    def test_exact_outcome_families_filter_the_parent_http_span(self):
        for panel_id, event in EVENTS.items():
            with self.subTest(event=event):
                panel = self.panels[panel_id]
                self.assertEqual(panel['datasource']['uid'], 'boohtacord_tempo')
                target = panel['targets'][0]
                self.assertEqual(target['tableType'], 'spans')
                query = target['query']
                for name in (event, event + '.rejected', event + '.failed'):
                    self.assertIn('event:name = "' + name + '"', query)
                for other in set(EVENTS.values()) - {event}:
                    self.assertNotIn(other, query)
                self.assertIn('PATCH /api/v1/admin/guild-settings', query)
                self.assertIn('span.user.id != nil', query)
                self.assertIn('span.session.id != nil', query)
                for variable in ('user', 'session', 'producer', 'api_version'):
                    self.assertIn('${' + variable + ':regex}', query)
                projection = query.split('| select(', 1)[1]
                self.assertIn('span.http.response.status_code', projection)
                self.assertNotIn('event:name', projection)
                organization = next(t for t in panel['transformations'] if t['id'] == 'organize')
                self.assertTrue(organization['options']['excludeByName'].get('event:name'))
                self.assertTrue(organization['options']['excludeByName'].get('http.route'))
                order = organization['options']['indexByName']
                self.assertLess(order['http.response.status_code'], order['Span ID'])
                self.assertLess(order['Span ID'], order['user.id'])
                self.assertNotIn('span.user.name', projection)
                self.assertIn('unknown', panel['fieldConfig']['defaults']['noValue'])
                self.assertIn('trace', panel['description'].lower())
