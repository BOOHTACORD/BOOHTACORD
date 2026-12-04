"""Generated contract fixtures must not masquerade as trace producers."""
import json
import tempfile
import unittest
from pathlib import Path

from .span_inventory import span_inventory


class SpanInventorySourceTest(unittest.TestCase):
    def test_rnnoise_consumer_does_not_claim_rtp_samples(self):
        from .audio_variants import separate_audio_samples
        row = {'source_name': 'voice.audio.sample', 'producer': [
            {'path': 'clients/web/src/voice/noise_suppression/telemetry.ts'},
            {'path': 'clients/web/src/voice/audio_diagnostics/telemetry.ts'}],
            'consumers': [{'panel': 69, 'dashboard_uid': 'boohtacord-traces'}, {'panel': 12}]}
        rtp, rnnoise = separate_audio_samples(row)
        self.assertEqual([p['panel'] for p in rtp['consumers']], [12])
        self.assertEqual([p['panel'] for p in rnnoise['consumers']], [69])
        self.assertEqual(rnnoise['producer'][0]['path'], 'clients/web/src/voice/noise_suppression/telemetry.ts')
        self.assertIn('noise.reason', rnnoise['attributes_or_labels'])

    def test_generated_fixture_is_not_a_producer(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            contract = root / 'contracts/telemetry-flow-v1.json'
            contract.parent.mkdir(parents=True)
            names = ['synthetic.actual', 'synthetic.fixture_only', 'realtime.reconnect']
            contract.write_text(json.dumps({'operations': names,
                'fields': {'app.flow.name': {'values': names}}}), encoding='utf-8')
            fixtures = root / 'clients/web/src/telemetry/flow_contract/fixtures.ts'
            fixtures.parent.mkdir(parents=True)
            fixtures.write_text('export default ["synthetic.actual", "synthetic.fixture_only"]', encoding='utf-8')
            actual = root / 'clients/web/src/actual.ts'
            actual.write_text("start('synthetic.actual'); start('realtime.reconnect')", encoding='utf-8')
            events = root / 'backend/internal/observability/trace_http/application_events.go'
            events.parent.mkdir(parents=True)
            events.write_text('', encoding='utf-8')
            rows = span_inventory(root, lambda p: {'path': p.relative_to(root).as_posix()},
                                  lambda *_: [], lambda *_: {})
            self.assertEqual([row['source_name'] for row in rows], ['synthetic.actual', 'realtime.reconnect'])
            self.assertEqual(rows[0]['producer'], [{'path': 'clients/web/src/actual.ts'}])
            self.assertIn('app.realtime.recovery.duration_ms', rows[1]['attributes_or_labels'])
