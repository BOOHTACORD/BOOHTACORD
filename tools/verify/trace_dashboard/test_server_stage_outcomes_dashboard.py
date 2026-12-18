"""Server stage consumers expose storage outcomes and global worker results."""
import json
import re
from pathlib import Path

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = Path(__file__).resolve().parents[3]
EXPECTED = {
    90: {'message.send.server': 2, 'message.store': 2},
    91: {'voice.lease.server': 1, 'voice.credential.server': 1},
    92: {'voice.channel.finalization': 1, 'voice.lease_notification.dispatch': 1,
         'voice.sfu_revocation.dispatch': 1},
}


class ServerStageOutcomeDashboardTest(DashboardFixture):
    def test_scoped_stage_panels_use_request_bound_client_claims(self):
        for ident in (90, 91):
            with self.subTest(panel=ident):
                panel, query = self.panel_query(ident)
                self.assertEqual(set(re.findall(r'(?<![:\w])name\s*=\s*"([^"]+)"', query)) - {'boohtacord-api'}, set(EXPECTED[ident]))
                selection, fields = query.split('|select(', 1)
                self.assertNotIn(' >> ', selection)
                for variable, field in (('platform', 'client.platform'), ('client_version', 'app.client.version')):
                    self.assertIn('({`${' + variable + ':regex}`=".*"}||{.' + field, selection)
                    self.assertIn('.' + field, fields)
                for variable in ('user', 'session', 'visit', 'flow', 'operation', 'media', 'outcome', 'producer', 'api_version'):
                    self.assertIn('${' + variable + ':regex}', selection)
                self.assertIn('span.user.id=~`${user:regex}`', selection)
                self.assertIn('span.session.id=~`${session:regex}`', selection)
                self.assertIn('.app.provenance="server_confirmed"', selection)
                self.assertIn('.app.flow.record="terminal"', selection)
                self.assertIn('.app.flow.outcome', fields)
                self.assertIn('.app.flow.reason', fields)
                self.assertIn('All', panel['description'])
                self.assert_consumers(ident)
        self.assertIn('.app.storage.result', self.panel_query(90)[1].split('|select(', 1)[1])

    def test_worker_panel_is_global_and_keeps_distinct_batch_counts(self):
        panel, query = self.panel_query(92)
        self.assertTrue(panel['title'].startswith('GLOBAL'))
        self.assertEqual(set(re.findall(r'(?<![:\w])name\s*=\s*"([^"]+)"', query)) - {'boohtacord-api'}, set(EXPECTED[92]))
        for variable in ('user', 'session', 'visit', 'flow', 'operation', 'media', 'platform', 'client_version', 'outcome'):
            self.assertIn('`${' + variable + ':regex}` = ".*"', query)
        for field in ('voice.channels.finalized', 'voice.notifications.emitted',
                      'voice.revocations.confirmed', 'voice.revocations.pending'):
            self.assertIn('span.' + field, query.split('| select(', 1)[1])
        self.assertIn('status', query.split('| select(', 1)[1])
        self.assert_consumers(92)

    def panel_query(self, ident):
        panel = self.panels[ident]
        self.assertIn(ident, [p['id'] for p in self.panels[29]['panels']])
        self.assertEqual(panel['datasource']['uid'], 'boohtacord_tempo')
        self.assertEqual(panel['targets'][0]['tableType'], 'spans')
        self.assertIn('unknown', panel['fieldConfig']['defaults']['noValue'])
        return panel, panel['targets'][0]['query']

    def assert_consumers(self, ident):
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        for name, count in EXPECTED[ident].items():
            rows = [r for r in catalog['signals'] if r['source_name'] == name]
            self.assertEqual(len(rows), count)
            for row in rows:
                self.assertIn({'path': 'docker/observability/dashboards/traces.json',
                               'dashboard_uid': 'boohtacord-traces', 'panel': ident}, row['consumers'])
                if ident in (90, 91):
                    self.assertIn('client.platform', row['attributes_or_labels'])
                    self.assertIn('app.client.version', row['attributes_or_labels'])
                if name == 'message.store':
                    self.assertIn('app.storage.result', row['attributes_or_labels'])
