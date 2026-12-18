"""Screen audience transitions are server state changes, not rendering claims."""
import json
import re
from pathlib import Path

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = Path(__file__).resolve().parents[3]
PRODUCER = ROOT / 'backend/internal/media/screen_viewer_presence/service.go'
ROUTES = ROOT / 'backend/internal/media/screen_viewer_presence/api/http_handler.go'


class ScreenAudienceDashboardTest(DashboardFixture):
    def test_scoped_audience_transition_consumer(self):
        events = re.findall(r'AddEvent\("(app\.screen\.[^"]+)"\)',
                            PRODUCER.read_text(encoding='utf-8'))
        self.assertEqual(len(events), 4)
        self.assertEqual(len(set(events)), 3)
        panel = self.panels[84]
        row = self.panels[29]
        self.assertTrue(row['collapsed'])
        self.assertIn(84, [child['id'] for child in row['panels']])
        target = panel['targets'][0]
        query = target['query']
        self.assertEqual(set(re.findall(r'event:name = "([^"]+)"', query)), set(events))
        routes = set(re.findall(r'mux\.Handle\("([^"]+/screen-viewers[^"]*)"',
                                ROUTES.read_text(encoding='utf-8')))
        self.assertEqual(len(routes), 5)
        self.assertIn('span.http.route != nil', query)
        self.assertIn('resource.service.name = "boohtacord-api"', query)
        for identity in ('user', 'session'):
            self.assertIn('span.' + identity + '.id != nil', query)
        for variable in ('user', 'session', 'producer', 'api_version', 'platform', 'client_version'):
            self.assertIn('${' + variable + ':regex}', query)
        projection = query.split('| select(', 1)[1]
        self.assertEqual(projection, 'span.user.id,span.session.id,span.http.route,'
                         'span.http.response.status_code,resource.service.version,span.client.platform,span.app.client.version)')
        self.assertEqual(panel['datasource']['uid'], 'boohtacord_tempo')
        self.assertEqual(target['tableType'], 'spans')
        self.assertEqual(target['limit'], 500)
        self.assertEqual(target['spss'], 50)
        overrides = {o['matcher']['options']: {p['id']: p['value'] for p in o['properties']}
                     for o in panel['fieldConfig']['overrides']}
        route_labels = overrides['http.route']['mappings'][0]['options']
        self.assertEqual(set(route_labels), routes)
        self.assertEqual(len({m['text'] for m in route_labels.values()}), len(routes))
        order = next(t for t in panel['transformations'] if t['id'] == 'organize')['options']['indexByName']
        self.assertLess(order['service.version'], order['user.id'])
        self.assertLess(order['service.version'], order['session.id'])
        self.assertGreaterEqual(overrides['service.version']['custom.width'], 300)
        self.assertGreaterEqual(overrides['http.route']['custom.width'], 280)
        self.assertIn('unknown', panel['fieldConfig']['defaults']['noValue'])
        self.assertIn('sampled', panel['description'])
        self.assertIn('кадр', panel['description'])
        self.assertIn('TTL', panel['description'])
        self.assertIn('200', panel['description'])
        self.assertIn('204', panel['description'])
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        rows = [r for r in catalog['signals'] if r['source_name'] in events]
        self.assertEqual(len(rows), 4)
        for signal in rows:
            self.assertIn({'path': 'docker/observability/dashboards/traces.json',
                           'dashboard_uid': 'boohtacord-traces', 'panel': 84}, signal['consumers'])
