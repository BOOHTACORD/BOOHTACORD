"""Bound the global desktop update history to actual observed phases."""
import json
from pathlib import Path

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = Path(__file__).resolve().parents[3]
FIELDS = ['platform', 'phase', 'reason', 'version', 'app.client.version', 'duration_ms']


class DesktopUpdateDashboardTest(DashboardFixture):
    def test_platform_and_client_version_do_not_imply_target_install(self):
        panel = self.panels[93]
        query = panel['targets'][0]['query']
        self.assertTrue(panel['title'].startswith('GLOBAL'))
        self.assertIn('name = "desktop.update"', query)
        self.assertIn('resource.service.name =~ "boohtacord-(windows|macos)"', query)
        self.assertIn('resource.service.name =~ `${producer:regex}`', query)
        self.assertIn('span.phase =~ "^(check|download|verify|stage|ready|apply|restart|restore|completed|rollback|failed|cancelled)$"', query)
        self.assertIn('span.platform =~ `${platform:regex}`', query)
        self.assertIn('({ `${client_version:regex}` = ".*" } || { span.app.client.version =~ `${client_version:regex}` })', query)
        for variable in ('user', 'session', 'visit', 'flow', 'operation', 'media', 'outcome', 'api_version'):
            self.assertIn('`${' + variable + ':regex}` = ".*"', query)
        self.assertEqual(query.split('| select(', 1)[1], 'status,' + ','.join('span.' + field for field in FIELDS) + ')')
        self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'unknown')
        self.assertEqual(panel['targets'][0]['tableType'], 'spans')
        self.assertIn('target version', panel['description'])
        self.assertIn('not evidence of an installed update', panel['description'])
        self.assertIn('previous transition', panel['description'])

    def test_catalog_declares_exact_legacy_relay_fields(self):
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_bytes())
        record = next(row for row in catalog['signals'] if row['source_name'] == 'desktop.update')
        self.assertEqual(record['attributes_or_labels'], FIELDS)
        self.assertEqual(record['attribute_contract'], 'backend/internal/observability/ingest_client_traces/desktop_update/attributes.go')
        self.assertEqual(record['consumers'], [{'path': 'docker/observability/dashboards/traces.json', 'dashboard_uid': 'boohtacord-traces', 'panel': 93}])
        self.assertEqual(record['consumer_review']['category'], 'declared_consumer')
        self.assertEqual(record['delivery']['runtime_status'], 'NOT_RUN')
