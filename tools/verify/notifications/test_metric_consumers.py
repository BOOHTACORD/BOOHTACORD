"""Notification queries select the stored source and preserve unknown state."""
import json
from pathlib import Path
import re
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3] / 'docker/observability'
API_JOB = 'job="boohtacord-otel-metrics"'
API_SERVICE = 'service_name="boohtacord-api"'
RELAY_JOB = 'job="boohtacord-push-relay"'
API_SELECTORS = re.compile(r'\bboohtacord_notification_[a-z0-9_]+\{([^}]*)\}')
API_NAMES = re.compile(r'\bboohtacord_notification_[a-z0-9_]+\b')


class NotificationMetricConsumersTest(unittest.TestCase):
    def test_api_native_mirrors_have_no_otel_only_direct_consumer(self):
        catalog = json.loads((ROOT.parents[1] / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        records = [row for row in catalog['signals'] if row['source_name'].startswith('boohtacord_notification_')]
        native = [row for row in records if row['delivery']['transport'] == 'private-prometheus']
        otlp = [row for row in records if row['delivery']['transport'] == 'OTLP']
        self.assertEqual(len(native), 9)
        self.assertEqual(len(otlp), 9)
        for row in native:
            self.assertEqual(row['consumers'], [])
            self.assertEqual(row['consumer_review']['category'], 'operational_only')
        for row in otlp:
            self.assertEqual(row['consumer_review']['category'], 'declared_consumer')

    def test_api_panels_scope_to_otel_and_gate_current_snapshot_freshness(self):
        dashboard = json.loads((ROOT / 'dashboards/notifications.json').read_text(encoding='utf-8'))
        panels = {panel['id']: panel for panel in dashboard['panels']}
        for panel_id in (1, 2, 3, 4, 5, 6, 7, 10):
            expr = panels[panel_id]['targets'][0]['expr']
            selectors = API_SELECTORS.findall(expr)
            self.assertTrue(selectors, panel_id)
            self.assertEqual(len(selectors), len(API_NAMES.findall(expr)))
            for selector in selectors:
                self.assertIn(API_JOB, selector)
                self.assertIn(API_SERVICE, selector)
            if panel_id in (1, 3, 4, 5, 6, 10):
                self.assertIn('notification_worker_tick_timestamp_seconds', expr)
            if panel_id in (3, 4, 6, 10):
                self.assertIn('notification_observer_up', expr)
        for panel_id in (8, 9):
            self.assertIn(RELAY_JOB, panels[panel_id]['targets'][0]['expr'])
        instance = next(v for v in dashboard['templating']['list'] if v['name'] == 'instance')
        self.assertIn(API_JOB, instance['query'])

    def test_current_stats_use_instant_values_and_distinguish_zero(self):
        dashboard = json.loads((ROOT / 'dashboards/notifications.json').read_text(encoding='utf-8'))
        panels = {panel['id']: panel for panel in dashboard['panels']}
        for panel_id, zero, one in ((1, 'Unavailable', 'Available'), (10, 'Disabled', 'Enabled')):
            panel = panels[panel_id]
            self.assertTrue(panel['targets'][0]['instant'])
            self.assertFalse(panel['targets'][0]['range'])
            self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'Unknown')
            mapping = panel['fieldConfig']['defaults']['mappings'][0]['options']
            self.assertEqual(mapping['0']['text'], zero)
            self.assertNotEqual(mapping['0']['color'], 'green')
            self.assertEqual(mapping['1']['text'], one)
        self.assertEqual(panels[7]['fieldConfig']['defaults']['unit'], 's')
        self.assertEqual(panels[7]['targets'][0]['legendFormat'], '{{stage}}')

    def test_remote_api_rules_do_not_require_publisher_scrape(self):
        remote = yaml.safe_load((ROOT / 'prometheus.remote.yaml').read_text())
        self.assertIn('/etc/prometheus/notification-alerts.yaml', remote['rule_files'])
        self.assertNotIn('/etc/prometheus/notification-relay-alerts.yaml', remote['rule_files'])
        local = yaml.safe_load((ROOT / 'prometheus.yaml').read_text())
        self.assertIn('/etc/prometheus/notification-relay-alerts.yaml', local['rule_files'])
        rules = yaml.safe_load((ROOT / 'notification-alerts.yaml').read_text())['groups'][0]['rules']
        for rule in rules:
            self.assertNotIn('push_relay', rule['expr'])
            selectors = API_SELECTORS.findall(rule['expr'])
            self.assertTrue(selectors)
            self.assertEqual(len(selectors), len(API_NAMES.findall(rule['expr'])))
            for selector in selectors:
                self.assertIn(API_JOB, selector)
                self.assertIn(API_SERVICE, selector)
        relay = yaml.safe_load((ROOT / 'notification-relay-alerts.yaml').read_text())['groups'][0]['rules']
        self.assertEqual({rule['alert'] for rule in relay}, {'NotificationRelayObservationMissing', 'NotificationRelayBacklogLate'})
