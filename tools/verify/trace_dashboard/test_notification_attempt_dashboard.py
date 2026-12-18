"""Notification transport attempts retain their bounded global scope."""
import json
from pathlib import Path

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = Path(__file__).resolve().parents[3]


class NotificationAttemptDashboardTest(DashboardFixture):
    def test_global_transport_history_uses_exact_outcomes_and_filters(self):
        panel = self.panels[94]
        query = panel['targets'][0]['query']
        self.assertTrue(panel['title'].startswith('GLOBAL'))
        self.assertIn('resource.service.name = "boohtacord-api"', query)
        self.assertIn('resource.service.name =~ `${producer:regex}`', query)
        self.assertIn('name = "notification.attempt"', query)
        self.assertIn('span.notification.transport =~ "^(web_push|mobile_relay|none)$"', query)
        self.assertIn('span.notification.outcome =~ "^(accepted_by_relay|accepted_by_provider|retry|delivery_unknown|permanent_failure|invalid_binding|other)$"', query)
        self.assertIn('({ `${api_version:regex}` = ".*" } || { resource.service.version =~ `${api_version:regex}` })', query)
        for variable in ('user', 'session', 'visit', 'flow', 'operation', 'media', 'outcome', 'platform', 'client_version'):
            self.assertIn('`${' + variable + ':regex}` = ".*"', query)
        self.assertEqual(query.split('| select(', 1)[1], 'status,span.notification.transport,span.notification.outcome,span.notification.reason,resource.service.version)')
        self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'unknown')
        self.assertEqual(panel['targets'][0]['tableType'], 'spans')
        for word in ('transport result', 'durable completion', 'OS display', 'configuration_error', 'sampled'):
            self.assertIn(word.lower(), panel['description'].lower())

    def test_catalog_and_notification_dashboard_point_to_one_consumer(self):
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_bytes())
        record = next(row for row in catalog['signals'] if row['source_name'] == 'notification.attempt')
        self.assertEqual(record['attributes_or_labels'], ['notification.outcome', 'notification.reason', 'notification.transport'])
        self.assertEqual(record['consumers'], [{'path': 'docker/observability/dashboards/traces.json', 'dashboard_uid': 'boohtacord-traces', 'panel': 94}])
        self.assertEqual(record['consumer_review']['category'], 'declared_consumer')
        self.assertEqual(record['delivery']['runtime_status'], 'NOT_RUN')
        dashboard = json.loads((ROOT / 'docker/observability/dashboards/notifications.json').read_bytes())
        self.assertEqual(dashboard['uid'], 'addressed-notifications-v1')
        self.assertTrue(any(link['url'] == '/d/boohtacord-traces?viewPanel=94' and link['keepTime'] for link in dashboard['links']))
