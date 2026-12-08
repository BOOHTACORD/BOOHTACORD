"""Ordinary RTP samples use a bounded, explicitly global sampled view."""
import json
import pathlib

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = pathlib.Path(__file__).resolve().parents[3]
BOUNDED_FIELDS = ['client.platform', 'voice.audio.profile', 'direction', 'codec', 'channels',
                  'sample_rate', 'dtx', 'red', 'fec', 'stereo', 'bitrate_kbps', 'packets',
                  'jitter_ms', 'loss_percent', 'concealed_samples', 'concealment_events']
# The only query field that is not part of the visible bounded view.
NOISE_HELPER = 'noise.engine'


class RtpDashboardTest(DashboardFixture):
    def selected(self, panel_id=73):
        query = self.panels[panel_id]['targets'][0]['query']
        return query.split('| select(', 1)[1][:-1].split(',')

    def transformation(self, panel_id, transform_id):
        return next(t for t in self.panels[panel_id]['transformations'] if t['id'] == transform_id)

    def test_rtp_panel_selects_only_bounded_relay_attributes(self):
        panel = self.panels[73]
        query = panel['targets'][0]['query']
        self.assertIn('GLOBAL', panel['title'])
        self.assertIn('name = "voice.audio.sample"', query)
        # Incomplete observations (a stored platform/profile without a
        # direction) must never reach the table, so the closed direction pair
        # stays an exact scoped predicate before the projection. An absent
        # span.noise.engine must not be required as nil here: Tempo 2.10.3
        # drops genuinely stored ordinary sender/receiver spans for that
        # predicate, so the noise classification moved into the table
        # transformation below.
        self.assertIn('span.direction =~ "^(sender|receiver)$"', query)
        self.assertLess(query.index('span.direction'), query.index('| select('))
        self.assertNotIn('noise.engine = nil', query)
        selected = self.selected()
        self.assertEqual([field for field in selected if field != 'span.' + NOISE_HELPER],
                         ['span.' + field for field in BOUNDED_FIELDS])
        # Explicit span scope keeps a same-named resource attribute from
        # replacing the stored span value in a rendered row.
        for field in selected:
            self.assertTrue(field.startswith('span.'), field)
        for forbidden in ('account', 'participant', 'room', 'device', 'user', 'session', 'lease'):
            self.assertNotIn(forbidden, query)
        self.assertIn('not exact counts', panel['description'])
        self.assertIn('ten-second window', panel['description'])
        self.assertIn('kilobits per second', panel['description'])
        self.assertIn('every stored value is a string', panel['description'])
        self.assertIn('unknown, never a measured zero', panel['description'])
        self.assertIn('incomplete observation', panel['description'])
        self.assertIn('panel stays unknown', panel['description'])
        self.assertIn('explicit span attributes', panel['description'])
        self.assertIn('panel 69 remains their independent consumer', panel['description'])
        self.assertIn('Dashboard filters do not apply', panel['description'])
        self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'unknown')
        order = self.transformation(73, 'organize')['options']
        self.assertLess(order['indexByName']['direction'], order['indexByName']['Span ID'])
        self.assertLess(order['indexByName']['concealment_events'], order['indexByName']['Span ID'])
        self.assertTrue(order['excludeByName']['Trace Name'])

    def test_rtp_panel_excludes_rnnoise_rows_and_hides_the_classification_field(self):
        panel = self.panels[73]
        ids = [t['id'] for t in panel['transformations']]
        self.assertIn('filterByValue', ids)
        self.assertLess(ids.index('filterByValue'), ids.index('organize'))
        # The query keeps span.noise.engine as the sole classification helper;
        # the transformation removes every row that carries it, which covers
        # pure and mixed RNNoise without asking Tempo for an absent attribute.
        exclusion = self.transformation(73, 'filterByValue')['options']
        self.assertEqual(exclusion['type'], 'exclude')
        self.assertEqual(exclusion['match'], 'any')
        self.assertEqual(exclusion['missingField'], 'ignore')
        self.assertEqual(exclusion['filters'],
                         [{'fieldName': NOISE_HELPER, 'config': {'id': 'isNotNull', 'options': {}}}])
        order = self.transformation(73, 'organize')['options']
        for field in (NOISE_HELPER, 'span.' + NOISE_HELPER):
            self.assertIn(field, order['excludeByName'])
            self.assertTrue(order['excludeByName'][field], field)

    def test_rtp_panel_projection_matches_the_generated_catalog_row(self):
        panel = self.panels[73]
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        row = next(signal for signal in catalog['signals']
                   if signal.get('source_name') == 'voice.audio.sample' and signal.get('signal_variant') == 'rtp')
        selected = [field[len('span.'):] for field in self.selected() if field != 'span.' + NOISE_HELPER]
        self.assertEqual(row['attributes_or_labels'], selected)
        self.assertEqual(row['attribute_contract'],
                         'backend/internal/observability/ingest_client_traces/voice_audio/attributes.go')
        self.assertIn({'path': 'docker/observability/dashboards/traces.json',
                       'dashboard_uid': 'boohtacord-traces', 'panel': 73}, row['consumers'])
        rnnoise = next(signal for signal in catalog['signals']
                       if signal.get('source_name') == 'voice.audio.sample' and signal.get('signal_variant') == 'rnnoise')
        self.assertEqual([consumer['panel'] for consumer in rnnoise['consumers']], [69])
        self.assertEqual(rnnoise['attribute_contract'],
                         'backend/internal/observability/ingest_client_traces/voice_audio/noise.go')