"""Preserve source identity and missing-data semantics for operational counters."""
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[3]
COUNTERS = {
    28: 'voice_platform_client_update_checks_total',
    29: 'voice_platform_realtime_reconnect_outcomes_total',
    30: 'voice_platform_upload_failures_total',
    31: 'voice_platform_voice_sfu_revocations_total',
    32: 'voice_platform_voice_sfu_revocations_total',
}
SNAPSHOTS = {
    'voice_platform_voice_participants_active',
    'voice_platform_voice_streams_active',
    'voice_platform_voice_screen_streams_active',
}
MATCH = 'on (job,instance,service_name,service_version,service_instance_id)'


class OperationalMetricConsumersTest(unittest.TestCase):
    def test_standalone_dashboards_select_boohtacord_metrics_by_default(self):
        for name in ('incidents.json', 'notifications.json', 'voice-roster.json'):
            with self.subTest(dashboard=name):
                dashboard = json.loads((ROOT / 'docker/observability/dashboards' / name).read_bytes())
                source = next(item for item in dashboard['templating']['list'] if item['name'] == 'DS_PROMETHEUS')
                self.assertEqual(source['current']['value'], 'boohtacord_metrics')

    def test_counters_use_one_collector_source_and_fresh_instance(self):
        dashboard = json.loads((ROOT / 'docker/observability/dashboards/incidents.json').read_bytes())
        panels = {p['id']: p for p in dashboard['panels']}
        for ident, name in COUNTERS.items():
            with self.subTest(panel=ident):
                panel = panels[ident]
                self.assertTrue(panel['title'].startswith('GLOBAL'))
                self.assertIn('unobserved', panel['fieldConfig']['defaults']['noValue'])
                expr = panel['targets'][0]['expr']
                self.assertIn('rate(' + name + '{job="boohtacord-otel-metrics",service_name="boohtacord-api"', expr)
                self.assertIn('[$__rate_interval]', expr)
                self.assertIn('boohtacord_incident_api_collection_timestamp_seconds', expr)
                self.assertIn(MATCH, expr)
                self.assertIn('up{job="boohtacord-otel-metrics"}', expr)
                self.assertNotIn('or vector(0)', expr)
        self.assertIn('outcome=~"confirmed|pending"', panels[31]['targets'][0]['expr'])
        self.assertIn('outcome="failed"', panels[32]['targets'][0]['expr'])

    def test_snapshot_and_alert_gate_counts_to_the_same_observation(self):
        dashboard = json.loads((ROOT / 'docker/observability/dashboards/media-qoe.json').read_bytes())
        panel = next(p for p in dashboard['panels'] if p['id'] == 19)
        self.assertTrue(panel['title'].startswith('GLOBAL'))
        expression = panel['targets'][0]['expr']
        self.assertIn('stat=~"participants|streams|screen_streams"', expression)
        self.assertIn('boohtacord_incident_livekit_snapshot_collected_at_seconds', expression)
        self.assertIn(MATCH, expression)
        self.assertNotIn('max(', expression)
        self.assertNotIn('job="boohtacord-livekit"', expression)
        alert = (ROOT / 'docker/observability/media-qoe-alerts.yaml').read_text(encoding='utf-8').split('alert: MediaClientTelemetryStale', 1)[1]
        self.assertIn('boohtacord_incident_livekit_snapshot_collected_at_seconds', alert)
        self.assertIn(MATCH, alert)
        self.assertIn('for: 3m', alert)

    def test_catalog_distinguishes_native_operations_from_collector_consumers(self):
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_bytes())['signals']
        for name in set(COUNTERS.values()) | SNAPSHOTS:
            with self.subTest(metric=name):
                native = next(r for r in catalog if r['source_name'] == name and r['delivery']['transport'] == 'private-prometheus')
                self.assertEqual(native['consumer_review']['category'], 'operational_only')
                self.assertIn('docs/observability/incident-signals.md', native['consumer_review']['operator_references'])
                if name in COUNTERS.values():
                    mirror = next(r for r in catalog if r['source_name'] == name and r['delivery']['transport'] == 'OTLP')
                    self.assertEqual(mirror['consumer_review']['category'], 'declared_consumer')
                    self.assertEqual(mirror['attributes_or_labels'], native['attributes_or_labels'])
        snapshot = next(r for r in catalog if r['source_name'] == 'boohtacord.incident.livekit.snapshot.collected_at')
        self.assertEqual(snapshot['consumer_review']['category'], 'declared_consumer')
