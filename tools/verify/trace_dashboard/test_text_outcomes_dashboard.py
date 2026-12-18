"""Text-channel HTTP outcome history uses bounded server event families."""
import json
from pathlib import Path
import re

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = Path(__file__).resolve().parents[3]
PRODUCER = ROOT / 'backend/internal/observability/trace_http/application_events.go'
TEXT_EVENTS = {'app.attachment.uploaded', 'app.archive.search.completed',
               'app.channel.read_cursor.advanced', 'app.channel.search.completed',
               'app.channel.readonly_archive.created', 'app.channel.readonly_archive.restored'}


class TextOutcomeDashboardTest(DashboardFixture):
    def test_exact_text_event_families_and_operator_scope(self):
        actions = dict(re.findall(r'"((?:POST|PUT|PATCH|DELETE|GET) /[^"]+)":\s*"(app\.[^"]+)"',
                                  PRODUCER.read_text(encoding='utf-8')))
        wanted = {name for name in actions.values() if name.startswith('app.message.') or name in TEXT_EVENTS}
        self.assertEqual(len(wanted), 14)
        self.assertIn(85, [child['id'] for child in self.panels[29]['panels']])
        panel = self.panels[85]
        target = panel['targets'][0]
        query = target['query']
        pattern = re.search(r'event:name =~ `([^`]+)`', query).group(1)
        self.assertTrue(pattern.startswith('^') and pattern.endswith('$'))
        for name in set(actions.values()):
            for suffix in ('', '.rejected', '.failed'):
                self.assertEqual(bool(re.fullmatch(pattern, name + suffix)), name in wanted, name + suffix)
        for name in wanted:
            self.assertIsNone(re.fullmatch(pattern, name + '.unknown'))
        self.assertIn('span.http.route != nil', query)
        self.assertIn('resource.service.name = "boohtacord-api"', query)
        for identity in ('user', 'session'):
            self.assertIn('span.' + identity + '.id != nil', query)
        for variable in ('user', 'session', 'producer', 'api_version', 'platform', 'client_version'):
            self.assertIn('${' + variable + ':regex}', query)
        self.assertEqual(query.split('| select(', 1)[1], 'span.user.id,span.session.id,span.http.route,'
                         'span.http.response.status_code,resource.service.version,span.client.platform,span.app.client.version)')
        self.assertEqual(panel['datasource']['uid'], 'boohtacord_tempo')
        self.assertEqual(target['tableType'], 'spans')
        self.assertEqual(target['limit'], 500)
        self.assertEqual(target['spss'], 50)
        overrides = {o['matcher']['options']: {p['id']: p['value'] for p in o['properties']}
                     for o in panel['fieldConfig']['overrides']}
        route_labels = overrides['http.route']['mappings'][0]['options']
        self.assertEqual(set(route_labels), {route for route, name in actions.items() if name in wanted})
        self.assertEqual(len({m['text'] for m in route_labels.values()}), len(wanted))
        order = next(t for t in panel['transformations'] if t['id'] == 'organize')['options']['indexByName']
        self.assertLess(order['service.version'], order['user.id'])
        self.assertLess(order['service.version'], order['session.id'])
        self.assertGreaterEqual(overrides['service.version']['custom.width'], 350)
        self.assertGreaterEqual(overrides['http.route']['custom.width'], 280)
        self.assertIn('unknown', panel['fieldConfig']['defaults']['noValue'])
        self.assertTrue(all(word in panel['description'] for word in ('2xx', '4xx', '5xx', 'sampled', 'идемпотент')))
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        rows = [r for r in catalog['signals'] if r['source_name'] in wanted]
        self.assertEqual(len(rows), len(wanted))
        for signal in rows:
            self.assertIn({'path': 'docker/observability/dashboards/traces.json',
                           'dashboard_uid': 'boohtacord-traces', 'panel': 85}, signal['consumers'])
