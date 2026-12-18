"""DM event history must preserve the authenticated actor and bounded HTTP outcome."""
import json
import re
from pathlib import Path

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = Path(__file__).resolve().parents[3]
PRODUCER = ROOT / 'backend/internal/observability/trace_http/application_events.go'


class DMOutcomeDashboardTest(DashboardFixture):
    def test_exact_mapped_dm_events_have_one_scoped_consumer(self):
        names = set(re.findall(r'"(app\.dm\.[^"]+)"', PRODUCER.read_text(encoding='utf-8')))
        self.assertEqual(len(names), 9)
        row = self.panels[29]
        self.assertTrue(row['collapsed'])
        self.assertIn(83, [panel['id'] for panel in row['panels']])
        panel = self.panels[83]
        query = panel['targets'][0]['query']
        expected = {name + suffix for name in names for suffix in ('', '.rejected', '.failed')}
        self.assertEqual(set(re.findall(r'event:name = "([^"]+)"', query)), expected)
        self.assertEqual(panel['datasource']['uid'], 'boohtacord_tempo')
        self.assertEqual(panel['targets'][0]['tableType'], 'spans')
        self.assertEqual(panel['targets'][0]['limit'], 500)
        self.assertEqual(panel['targets'][0]['spss'], 50)
        self.assertIn('span.user.id != nil', query)
        self.assertIn('span.session.id != nil', query)
        self.assertIn('resource.service.name = "boohtacord-api"', query)
        for variable in ('user', 'session', 'producer', 'api_version', 'platform', 'client_version'):
            self.assertIn('${' + variable + ':regex}', query)
        projection = query.split('| select(', 1)[1]
        self.assertEqual(projection, 'span.user.id,span.session.id,span.http.route,'
                         'span.http.response.status_code,resource.service.version,span.client.platform,span.app.client.version)')
        organization = next(t for t in panel['transformations'] if t['id'] == 'organize')['options']
        self.assertTrue(organization['excludeByName']['event:name'])
        self.assertFalse(organization['excludeByName'].get('http.route', False))
        order = organization['indexByName']
        self.assertLess(order['http.route'], order['Span ID'])
        self.assertLess(order['http.response.status_code'], order['Span ID'])
        self.assertLess(order['Span ID'], order['user.id'])
        self.assertLess(order['client.platform'], order['user.id'])
        self.assertLess(order['app.client.version'], order['user.id'])
        self.assertIn('unknown', panel['fieldConfig']['defaults']['noValue'])
        columns = {o['matcher']['options']: {p['id']: p['value'] for p in o['properties']}
                   for o in panel['fieldConfig']['overrides']}
        self.assertGreaterEqual(columns['http.route'].get('custom.width', 0), 600)
        self.assertLessEqual(columns['http.response.status_code'].get('custom.width', 999), 100)
        self.assertGreaterEqual(columns['client.platform'].get('custom.width', 0), 145)
        self.assertGreaterEqual(columns['app.client.version'].get('custom.width', 0), 145)
        self.assertIn('sampled', panel['description'])
        self.assertIn('idempotent', panel['description'])
        self.assertIn('trace', panel['description'].lower())
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        dm = [row for row in catalog['signals'] if row['source_name'] in names]
        self.assertEqual(len(dm), 9)
        for signal in dm:
            self.assertIn({'path': 'docker/observability/dashboards/traces.json',
                           'dashboard_uid': 'boohtacord-traces', 'panel': 83}, signal['consumers'])
