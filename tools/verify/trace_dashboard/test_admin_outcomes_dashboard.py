"""Administrative HTTP results and server stages retain distinct scope."""
import json
from pathlib import Path
import re

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = Path(__file__).resolve().parents[3]
PRODUCER = ROOT / 'backend/internal/observability/trace_http/application_events.go'
CHANNEL_EVENTS = {'app.channel.created', 'app.channel.reordered', 'app.channel.renamed',
                  'app.channel.moved', 'app.channel.archived'}
STAGES = {'admin.account.update.server', 'voice.revoke.server'}


class AdminOutcomeDashboardTest(DashboardFixture):
    def test_exact_admin_event_families_and_operator_scope(self):
        actions = dict(re.findall(r'"((?:POST|PUT|PATCH|DELETE|GET) /[^"]+)":\s*"(app\.[^"]+)"',
                                  PRODUCER.read_text(encoding='utf-8')))
        wanted = {name for name in actions.values() if name.startswith(('app.admin.', 'app.category.')) or name in CHANNEL_EVENTS}
        self.assertEqual(len(wanted), 14)
        row = self.panels[29]
        self.assertTrue(row['collapsed'])
        self.assertIn(86, [child['id'] for child in row['panels']])
        panel = self.panels[86]
        query = self.scoped_query(panel)
        pattern = re.search(r'event:name =~ `([^`]+)`', query).group(1)
        for name in set(actions.values()):
            for suffix in ('', '.rejected', '.failed'):
                self.assertEqual(bool(re.fullmatch(pattern, name + suffix)), name in wanted, name + suffix)
        for name in wanted:
            self.assertIsNone(re.fullmatch(pattern, name + '.unknown'))
        self.assertIn('span.http.route != nil', query)
        self.assertEqual(query.split('| select(', 1)[1], 'span.user.id,span.session.id,span.http.route,'
                         'span.http.response.status_code,resource.service.version,span.client.platform,span.app.client.version)')
        overrides = self.overrides(panel)
        route_labels = overrides['http.route']['mappings'][0]['options']
        self.assertEqual(set(route_labels), {route for route, name in actions.items() if name in wanted})
        self.assertEqual(len({m['text'] for m in route_labels.values()}), len(wanted))
        self.assertTrue(all(word in panel['description'] for word in ('2xx', '4xx', '5xx', 'sampled', '202')))
        self.assert_consumers(wanted, 86)

    def test_server_stage_panel_matches_actual_service_spans(self):
        panel = self.panels[87]
        self.assertIn(87, [child['id'] for child in self.panels[29]['panels']])
        query = self.scoped_query(panel)
        self.assertEqual(set(re.findall(r'(?<![:\w])name = "([^"]+)"', query)) - {'boohtacord-api'}, STAGES)
        for field in ('app.flow.stage', 'app.flow.outcome', 'app.flow.reason', 'app.provenance'):
            self.assertIn('span.' + field, query)
        self.assertIn('http.route', self.panels[86]['targets'][0]['query'])
        self.assertNotIn('span.http.route', query)
        self.assertIn('All', panel['description'])
        self.assertIn('86', panel['description'])
        self.assertEqual(set(self.overrides(panel)['Name']['mappings'][0]['options']), STAGES)
        self.assert_consumers(STAGES, 87)

    def scoped_query(self, panel):
        target = panel['targets'][0]
        query = target['query']
        self.assertIn('resource.service.name = "boohtacord-api"', query)
        for identity in ('user', 'session'):
            self.assertIn('span.' + identity + '.id != nil', query)
        for variable in ('user', 'session', 'producer', 'api_version', 'platform', 'client_version'):
            self.assertIn('${' + variable + ':regex}', query)
        self.assertEqual(panel['datasource']['uid'], 'boohtacord_tempo')
        self.assertEqual(target['tableType'], 'spans')
        self.assertEqual(target['limit'], 500)
        self.assertEqual(target['spss'], 50)
        self.assertIn('unknown', panel['fieldConfig']['defaults']['noValue'])
        return query

    def overrides(self, panel):
        return {o['matcher']['options']: {p['id']: p['value'] for p in o['properties']}
                for o in panel['fieldConfig']['overrides']}

    def assert_consumers(self, names, panel_id):
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        rows = [r for r in catalog['signals'] if r['source_name'] in names]
        self.assertEqual(len(rows), len(names))
        for signal in rows:
            self.assertIn({'path': 'docker/observability/dashboards/traces.json',
                           'dashboard_uid': 'boohtacord-traces', 'panel': panel_id}, signal['consumers'])
