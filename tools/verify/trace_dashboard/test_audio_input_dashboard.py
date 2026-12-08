"""Microphone input switching uses a bounded, explicitly global sampled view."""
import json
import pathlib

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = pathlib.Path(__file__).resolve().parents[3]


class AudioInputDashboardTest(DashboardFixture):
    def test_audio_input_panel_selects_only_bounded_outcome_attributes(self):
        panel = self.panels[70]
        query = panel['targets'][0]['query']
        self.assertIn('GLOBAL', panel['title'])
        self.assertIn('name = "audio.input.switch"', query)
        # A stored span carrying only platform, or platform plus a single
        # valid string, is an incomplete observation. Both closed vocabularies
        # stay exact scoped predicates before the projection, so neither shape
        # reaches the table and it renders unknown instead of a platform with
        # a missing phase or result.
        self.assertIn('span.phase =~ "^(prejoin|active|reconnect)$"', query)
        self.assertIn('span.result =~ "^(success|fallback|error)$"', query)
        self.assertLess(query.index('span.phase'), query.index('| select('))
        self.assertLess(query.index('span.result'), query.index('| select('))
        self.assertEqual(query.split('| select(', 1)[1], '.platform,.phase,.result)')
        for field in ('platform', 'phase', 'result'):
            self.assertIn('.' + field, query)
        for forbidden in ('device', 'user', 'session', 'pcm', 'level'):
            self.assertNotIn(forbidden, query)
        self.assertIn('not exact counts', panel['description'])
        self.assertIn('success', panel['description'])
        self.assertIn('fallback', panel['description'])
        self.assertIn('error', panel['description'])
        self.assertIn('prejoin', panel['description'])
        self.assertIn('active', panel['description'])
        self.assertIn('reconnect', panel['description'])
        self.assertIn('unknown, never a measured zero', panel['description'])
        self.assertIn('incomplete observation', panel['description'])
        self.assertIn('yields no row and the panel stays unknown', panel['description'])
        self.assertIn('searchable in Tempo', panel['description'])
        self.assertIn('Dashboard filters do not apply', panel['description'])
        self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'unknown')
        order = next(t for t in panel['transformations'] if t['id'] == 'organize')['options']
        self.assertLess(order['indexByName']['platform'], order['indexByName']['Span ID'])
        self.assertLess(order['indexByName']['phase'], order['indexByName']['Span ID'])
        self.assertLess(order['indexByName']['result'], order['indexByName']['Span ID'])
        self.assertTrue(order['excludeByName']['Trace Name'])

    def test_audio_input_panel_projection_matches_the_generated_catalog_row(self):
        panel = self.panels[70]
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        row = next(signal for signal in catalog['signals'] if signal.get('source_name') == 'audio.input.switch')
        selected = [field[1:] for field in panel['targets'][0]['query'].split('| select(', 1)[1][:-1].split(',')]
        self.assertEqual(row['attributes_or_labels'], selected)
        self.assertEqual(row['attribute_contract'],
                         'backend/internal/observability/ingest_client_traces/audio_input.go')
        self.assertEqual([consumer['panel'] for consumer in row['consumers']], [70])
        self.assertEqual(row['delivery']['runtime_status'], 'NOT_RUN')
