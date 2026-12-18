"""Identity HTTP and welcome outcomes preserve anonymous and verified scope."""
import json
from pathlib import Path
import re

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = Path(__file__).resolve().parents[3]
HTTP_EVENTS = {'app.auth.registered', 'app.auth.signed_out', 'app.auth.password_reset',
               'app.profile.updated', 'app.profile.password_changed',
               'app.profile.avatar.changed', 'app.profile.avatar.deleted'}
WELCOME_EVENTS = {'app.registration.welcome.published', 'app.registration.welcome.skipped',
                  'app.registration.welcome.failed'}


class IdentityOutcomeDashboardTest(DashboardFixture):
    def test_identity_families_exact_and_attribution_optional(self):
        source = (ROOT / 'backend/internal/observability/trace_http/application_events.go').read_text(encoding='utf-8')
        actions = dict(re.findall(r'"((?:POST|PATCH|PUT|DELETE|GET) /[^"]+)":\s*"(app\.[^"]+)"', source))
        panel = self.panels[88]
        query = self.scoped_query(88)
        matcher = re.search(r'event:name =~ `([^`]+)`', query).group(1)
        for event in actions.values():
            for suffix in ('', '.rejected', '.failed'):
                self.assertEqual(bool(re.fullmatch(matcher, event + suffix)), event in HTTP_EVENTS, event + suffix)
        for key in ('user', 'session'):
            self.assertIn('({ `${' + key + ':regex}` = ".*" } || { span.' + key + '.id != nil', query)
        routes = self.overrides(panel)['http.route']['mappings'][0]['options']
        self.assertEqual(set(routes), {route for route, event in actions.items() if event in HTTP_EVENTS})
        self.assertTrue(all(word in panel['description'] for word in ('All', '2xx', '4xx', '5xx', '204', 'sampled')))
        self.assert_consumers(HTTP_EVENTS, 88)

    def test_welcome_event_family_and_committed_identity(self):
        query = self.scoped_query(89)
        panel = self.panels[89]
        self.assertIn('name = "registration.welcome"', query)
        matcher = re.search(r'event:name =~ `([^`]+)`', query).group(1)
        for name in WELCOME_EVENTS:
            self.assertTrue(re.fullmatch(matcher, name))
            self.assertFalse(re.fullmatch(matcher, name + '.rejected'))
        self.assertFalse(re.fullmatch(matcher, 'app.registration.welcome.unknown'))
        self.assertIn('span.db.committed = true && span.user.id != nil', query)
        self.assertIn('span.session.id != nil', query)
        for field in ('welcome.outcome', 'welcome.enabled', 'db.committed', 'operation.failure_stage'):
            self.assertIn('span.' + field, query.split('| select(', 1)[1])
        self.assertIn('All', panel['description'])
        self.assert_consumers(WELCOME_EVENTS, 89)

    def scoped_query(self, ident):
        panel = self.panels[ident]
        self.assertIn(ident, [p['id'] for p in self.panels[29]['panels']])
        self.assertEqual(panel['datasource']['uid'], 'boohtacord_tempo')
        target = panel['targets'][0]
        query = target['query']
        self.assertIn('resource.service.name = "boohtacord-api"', query)
        for key in ('user', 'session', 'api_version', 'producer', 'platform', 'client_version'):
            self.assertIn('${' + key + ':regex}', query)
        self.assertEqual(target['tableType'], 'spans')
        self.assertIn('unknown', panel['fieldConfig']['defaults']['noValue'])
        return query

    def overrides(self, panel):
        return {o['matcher']['options']: {p['id']: p['value'] for p in o['properties']}
                for o in panel['fieldConfig']['overrides']}

    def assert_consumers(self, names, ident):
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        rows = [r for r in catalog['signals'] if r['source_name'] in names]
        self.assertEqual(len(rows), len(names))
        for signal in rows:
            self.assertIn({'path': 'docker/observability/dashboards/traces.json',
                           'dashboard_uid': 'boohtacord-traces', 'panel': ident}, signal['consumers'])
