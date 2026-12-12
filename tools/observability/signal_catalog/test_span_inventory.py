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

    def test_audio_input_switch_row_carries_relay_contract_not_flow_core(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            contract = root / 'contracts/telemetry-flow-v1.json'
            contract.parent.mkdir(parents=True)
            contract.write_text(json.dumps({'operations': ['audio.input.switch'],
                'fields': {'app.flow.name': {'values': ['audio.input.switch']}}}), encoding='utf-8')
            reporting = root / 'clients/web/src/voice/audio_input_reporting.ts'
            reporting.parent.mkdir(parents=True)
            reporting.write_text("startSpan('audio.input.switch')", encoding='utf-8')
            events = root / 'backend/internal/observability/trace_http/application_events.go'
            events.parent.mkdir(parents=True)
            events.write_text('', encoding='utf-8')
            rows = span_inventory(root, lambda p: {'path': p.relative_to(root).as_posix()},
                                  lambda *_: [], lambda *_: {})
        self.assertEqual([row['source_name'] for row in rows], ['audio.input.switch'])
        row = rows[0]
        self.assertEqual(row['attributes_or_labels'], ['platform', 'phase', 'result'])
        self.assertNotIn('session.id', row['attributes_or_labels'])
        self.assertFalse(any(key.startswith('app.flow.') for key in row['attributes_or_labels']))
        self.assertEqual(row['attribute_contract'],
                         'backend/internal/observability/ingest_client_traces/audio_input.go')
        self.assertIn('prejoin, active or reconnect', row['attribute_scope'])
        self.assertIn('success, fallback or error', row['attribute_scope'])
        self.assertIn('keeps platform alone', row['attribute_scope'])
        self.assertIn('never exported', row['attribute_scope'])

    def test_voice_disconnect_row_carries_relay_contract_not_flow_core(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            contract = root / 'contracts/telemetry-flow-v1.json'
            contract.parent.mkdir(parents=True)
            contract.write_text(json.dumps({'operations': ['voice.disconnect'],
                'fields': {'app.flow.name': {'values': ['voice.disconnect']}}}), encoding='utf-8')
            reporting = root / 'clients/web/src/voice/disconnect_notice/reporting.ts'
            reporting.parent.mkdir(parents=True)
            reporting.write_text("startSpan('voice.disconnect')", encoding='utf-8')
            events = root / 'backend/internal/observability/trace_http/application_events.go'
            events.parent.mkdir(parents=True)
            events.write_text('', encoding='utf-8')
            rows = span_inventory(root, lambda p: {'path': p.relative_to(root).as_posix()},
                                  lambda *_: [], lambda *_: {})
        self.assertEqual([row['source_name'] for row in rows], ['voice.disconnect'])
        row = rows[0]
        self.assertEqual(row['attributes_or_labels'], ['client.platform', 'voice.disconnect.reason',
                                                       'voice.disconnect.source', 'voice.reconnect_allowed'])
        self.assertNotIn('session.id', row['attributes_or_labels'])
        self.assertFalse(any(key.startswith('app.flow.') for key in row['attributes_or_labels']))
        self.assertEqual(row['attribute_contract'],
                         'backend/internal/observability/ingest_client_traces/voice_disconnect/attributes.go')
        self.assertIn('client.platform', row['attribute_scope'])
        self.assertIn('valid reason/source pair', row['attribute_scope'])
        self.assertIn('server derives', row['attribute_scope'])

    def test_voice_volume_preference_row_carries_relay_contract_not_flow_core(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            contract = root / 'contracts/telemetry-flow-v1.json'
            contract.parent.mkdir(parents=True)
            contract.write_text(json.dumps({'operations': ['voice.volume.preference'],
                'fields': {'app.flow.name': {'values': ['voice.volume.preference']}}}), encoding='utf-8')
            reporting = root / 'clients/web/src/voice/participant_volume/reporting.ts'
            reporting.parent.mkdir(parents=True)
            reporting.write_text("startSpan('voice.volume.preference')", encoding='utf-8')
            events = root / 'backend/internal/observability/trace_http/application_events.go'
            events.parent.mkdir(parents=True)
            events.write_text('', encoding='utf-8')
            rows = span_inventory(root, lambda p: {'path': p.relative_to(root).as_posix()},
                                  lambda *_: [], lambda *_: {})
        self.assertEqual([row['source_name'] for row in rows], ['voice.volume.preference'])
        row = rows[0]
        self.assertEqual(row['attributes_or_labels'], ['client.platform', 'volume_preference_apply'])
        self.assertNotIn('session.id', row['attributes_or_labels'])
        self.assertFalse(any(key.startswith('app.flow.') for key in row['attributes_or_labels']))
        self.assertEqual(row['attribute_contract'],
                         'backend/internal/observability/ingest_client_traces/volume_preference/attributes.go')
        self.assertIn('client.platform', row['attribute_scope'])
        self.assertIn('success, fallback or error', row['attribute_scope'])
        self.assertIn('never exported', row['attribute_scope'])
        self.assertIn('per-outcome sample window', row['frequency'])

    def test_voice_audio_rtp_row_carries_relay_contract_not_flow_core(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            contract = root / 'contracts/telemetry-flow-v1.json'
            contract.parent.mkdir(parents=True)
            contract.write_text(json.dumps({'operations': ['voice.audio.sample'],
                'fields': {'app.flow.name': {'values': ['voice.audio.sample']}}}), encoding='utf-8')
            diagnostics = root / 'clients/web/src/voice/audio_diagnostics/telemetry.ts'
            diagnostics.parent.mkdir(parents=True)
            diagnostics.write_text("startSpan('voice.audio.sample')", encoding='utf-8')
            noise = root / 'clients/web/src/voice/noise_suppression/telemetry.ts'
            noise.parent.mkdir(parents=True)
            noise.write_text("startSpan('voice.audio.sample')", encoding='utf-8')
            events = root / 'backend/internal/observability/trace_http/application_events.go'
            events.parent.mkdir(parents=True)
            events.write_text('', encoding='utf-8')
            rows = span_inventory(root, lambda p: {'path': p.relative_to(root).as_posix()},
                                  lambda *_: [], lambda *_: {})
        variants = {row['signal_variant']: row for row in rows}
        self.assertEqual(sorted(variants), ['rnnoise', 'rtp'])
        row = variants['rtp']
        self.assertEqual(row['attributes_or_labels'],
                         ['client.platform', 'voice.audio.profile', 'direction', 'codec', 'channels',
                          'sample_rate', 'dtx', 'red', 'fec', 'stereo', 'bitrate_kbps', 'packets',
                          'jitter_ms', 'loss_percent', 'concealed_samples', 'concealment_events'])
        self.assertNotIn('session.id', row['attributes_or_labels'])
        self.assertFalse(any(key.startswith('app.flow.') for key in row['attributes_or_labels']))
        self.assertEqual(row['attribute_contract'],
                         'backend/internal/observability/ingest_client_traces/voice_audio/attributes.go')
        self.assertIn('closed sender/receiver pair', row['attribute_scope'])
        self.assertIn('every stored value is a string', row['attribute_scope'])
        self.assertIn('never exported', row['attribute_scope'])
        noise_row = variants['rnnoise']
        self.assertEqual(noise_row['attribute_contract'],
                         'backend/internal/observability/ingest_client_traces/voice_audio/noise.go')
        self.assertEqual(noise_row['attributes_or_labels'][0], 'noise.engine')
