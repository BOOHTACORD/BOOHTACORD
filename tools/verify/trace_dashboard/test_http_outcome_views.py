"""HTTP and client outcomes retain their separate meanings."""
import unittest

from tools.verify.trace_dashboard.fixture import DashboardFixture


class HTTPOutcomeViewsTest(DashboardFixture):
    def test_errors_are_separate_from_denials_and_user_cancellations(self):
        errors = self.panels[43]['targets'][0]['query']
        choices = self.panels[50]['targets'][0]['query']
        self.assertIn('"failed|timeout"', errors)
        self.assertIn('"rejected|cancelled|superseded"', choices)
        self.assertNotIn('duration >', self.panels[41]['targets'][0]['query'])
        self.assertIn('status = error', self.panels[51]['targets'][0]['query'])
        self.assertIn('.http.response.status_code >= 500', self.panels[51]['targets'][0]['query'])
        self.assertNotIn('.http.response.status_code >= 400', self.panels[51]['targets'][0]['query'])
        self.assertIn('denials', self.panels[51]['description'])
        self.assertIn('no fabricated user identity', self.panels[51]['description'])
        self.assertIn('GLOBAL', self.panels[51]['title'])

    def test_api_denials_rate_limits_and_server_failures_have_separate_views(self):
        denials = self.panels[62]
        rate_limits = self.panels[63]
        failures = self.panels[64]
        self.assertIn('.http.response.status_code >= 400', denials['targets'][0]['query'])
        self.assertIn('.http.response.status_code < 500', denials['targets'][0]['query'])
        self.assertIn('.http.response.status_code != 429', denials['targets'][0]['query'])
        self.assertIn('.http.response.status_code = 429', rate_limits['targets'][0]['query'])
        self.assertIn('.http.response.status_code >= 500', failures['targets'][0]['query'])
        self.assertIn('status = error', failures['targets'][0]['query'])
        for panel in (denials, rate_limits, failures):
            self.assertIn('GLOBAL', panel['title'])
            self.assertIn('not exact counts', panel['description'])


    def test_http_attribution_uses_optional_authenticated_span_metadata(self):
        scoped = (21, 24, 25, 78, 79, 80, 83)
        global_views = (51, 62, 63, 64)
        for panel_id in scoped + global_views:
            query = self.panels[panel_id]['targets'][0]['query']
            with self.subTest(panel=panel_id):
                for variable, field in (('platform', 'span.client.platform'),
                                        ('client_version', 'span.app.client.version'),
                                        ('api_version', 'resource.service.version')):
                    self.assertIn('`${' + variable + ':regex}` = ".*"', query)
                    self.assertIn(field + ' =~ `${' + variable + ':regex}`', query)
                self.assertEqual('${user:regex}' in query, panel_id in scoped)
                self.assertEqual('${session:regex}' in query, panel_id in scoped)
                if panel_id != 21:
                    projection = query.split('| select(', 1)[1]
                    self.assertIn('span.client.platform', projection)
                    self.assertIn('span.app.client.version', projection)
                    self.assertIn('resource.service.version', projection)
        for panel_id in (81, 82):
            self.assertNotIn('${client_version:regex}', self.panels[panel_id]['targets'][0]['query'])

    def test_media_samples_are_history_not_merged_unrelated_last_values(self):
        for panel_id in (33, 34, 45):
            panel = self.panels[panel_id]
            self.assertFalse(any(t['id'] == 'groupBy' for t in panel.get('transformations', [])))
            query = panel['targets'][0]['query']
            self.assertIn('.app.media.session.id', query)
            self.assertIn('${media:regex}', query)
        self.assertIn('uncorrelated', self.panels[33]['description'])
        self.assertIn('sample age', self.panels[45]['description'])
        self.assertIn('kbps', self.panels[34]['description'])


if __name__ == "__main__":
    unittest.main()
