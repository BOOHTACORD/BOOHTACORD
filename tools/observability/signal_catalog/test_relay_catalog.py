"""The catalog reflects reviewed relay labels and reconnect context."""
import unittest

from .build import build
from .labels import otel_labels


class RelayCatalogTest(unittest.TestCase):
    def test_metrics_and_reconnect_fields_have_reviewed_bounded_contracts(self):
        catalog = {row['source_name']: row for row in build()['signals']}
        for name in ('boohtacord.screen.telemetry.relay.operations', 'boohtacord.screen.telemetry.relay.duration'):
            self.assertEqual(catalog[name]['attributes_or_labels'], ['outcome'])
            self.assertEqual(catalog[name]['delivery']['runtime_status'], 'NOT_RUN')
        self.assertTrue(any(c.get('panel') == 26 for c in catalog['boohtacord.screen.telemetry.relay.operations']['consumers']))
        self.assertIn('app.realtime.trigger', catalog['realtime.reconnect']['attributes_or_labels'])
        self.assertNotIn('app.realtime.trigger', catalog['voice.join']['attributes_or_labels'])
        background_panels = {row.get('panel') for row in catalog['voice.background']['consumers']}
        self.assertTrue({41, 42, 43, 48, 50}.issubset(background_panels))
        self.assertNotIn(44, background_panels)
        with self.assertRaises(ValueError):
            otel_labels('boohtacord.screen.telemetry.relay.unknown')

    def test_private_screen_metrics_have_explicit_separate_operator_role(self):
        expected = {
            'adaptation_total', 'collection_state_total', 'quality_total', 'reports_total',
            'last_report_timestamp_seconds', 'bitrate_kbps', 'dropped_frames', 'fps',
            'jitter_ms', 'packet_loss_percent', 'packet_loss_window_ms', 'rtt_ms',
            'sample_age_ms', 'target_shortfall_percent',
        }
        prefix = 'voice_platform_client_screen_'
        rows = [row for row in build()['signals'] if row['source_name'].startswith(prefix)]
        self.assertEqual({row['source_name'].removeprefix(prefix) for row in rows}, expected)
        for row in rows:
            with self.subTest(signal=row['source_name']):
                self.assertEqual(row['delivery']['transport'], 'private-prometheus')
                self.assertEqual(row['delivery']['runtime_status'], 'NOT_RUN')
                self.assertEqual(row['consumer_review']['category'], 'operational_only')
                self.assertIn('docs/runbooks/screen-qoe-sources.md',
                              row['consumer_review']['operator_references'])
                self.assertFalse(row['consumers'])
