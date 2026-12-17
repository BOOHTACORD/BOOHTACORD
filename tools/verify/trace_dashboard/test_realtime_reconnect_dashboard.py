"""Realtime reconnect recovery and failure stay separate, identity-free global views."""
import json
import pathlib
import unittest

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = pathlib.Path(__file__).resolve().parents[3]
CLIENTS = 'boohtacord-(web|android|ios|windows|macos)'
SELECTED = ('.app.flow.outcome,.app.realtime.trigger,.app.flow.reason,.app.flow.stage,'
            '.app.flow.attempt,.app.realtime.recovery.duration_ms,.app.client.version,.client.platform')


class RealtimeReconnectDashboardTest(DashboardFixture):
    def query(self, panel_id):
        return self.panels[panel_id]['targets'][0]['query']

    def test_completed_recoveries_and_failed_attempts_are_separate_global_tables(self):
        for panel_id, outcome in ((74, '.app.flow.outcome = "success"'), (75, '.app.flow.outcome =~ "^(failed|timeout)$"')):
            panel = self.panels[panel_id]
            query = self.query(panel_id)
            self.assertIn('GLOBAL', panel['title'])
            self.assertEqual(panel['type'], 'table')
            self.assertEqual(panel['datasource']['uid'], 'boohtacord_tempo')
            self.assertEqual(panel['targets'][0]['tableType'], 'spans')
            self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'unknown')
            # One closed client producer set and one terminal record per row: a
            # start or checkpoint record must not stand for an attempt outcome.
            self.assertIn(f'resource.service.name =~ "{CLIENTS}"', query)
            self.assertIn('name = "realtime.reconnect"', query)
            self.assertNotIn('name =~ "realtime', query)
            self.assertIn('.app.schema.version = 1', query)
            self.assertIn('.app.flow.record = "terminal"', query)
            self.assertIn(outcome, query)
            self.assertLess(query.index('.app.flow.record'), query.index('| select('))
            self.assertLess(query.index('.app.flow.outcome'), query.index('| select('))
            # No dashboard variable: these panels are GLOBAL and stay readable
            # without a selected user, session, visit, flow, operation or outcome.
            self.assertNotIn('${', query)
            for identity in ('user.id', 'session.id', 'app.visit.id', 'app.flow.id', 'app.media.session.id'):
                self.assertNotIn(identity, query)

    def test_outcome_classes_never_overlap_and_expected_outcomes_are_not_failures(self):
        recovered, failed = self.query(74), self.query(75)
        self.assertIn('.app.flow.outcome = "success"', recovered)
        self.assertNotIn('failed', recovered)
        self.assertIn('^(failed|timeout)$', failed)
        for expected in ('cancelled', 'rejected', 'superseded', 'unknown'):
            self.assertNotIn(expected, recovered)
            self.assertNotIn(expected, failed)

    def test_recovery_time_is_projected_only_where_it_is_measured(self):
        self.assertEqual(self.query(74).split('| select(', 1)[1], SELECTED + ')')
        self.assertEqual(self.query(75).split('| select(', 1)[1], SELECTED.replace(
            '.app.realtime.recovery.duration_ms,', '') + ')')
        overrides = {o['matcher']['options']: {p['id']: p['value'] for p in o['properties']}
                     for o in self.panels[74]['fieldConfig']['overrides']}
        self.assertEqual(overrides['app.realtime.recovery.duration_ms']['unit'], 'ms')
        self.assertEqual(overrides['app.realtime.recovery.duration_ms']['displayName'], 'Ready recovery')
        self.assertFalse(self.panels[75]['fieldConfig']['overrides'])

    def test_version_and_platform_binding_columns_are_ordered_and_identity_free(self):
        for panel_id, tail in ((74, 'app.realtime.recovery.duration_ms'), (75, 'Span ID')):
            order = next(t for t in self.panels[panel_id]['transformations'] if t['id'] == 'organize')['options']
            columns = ['Start time', 'app.flow.outcome', 'client.platform', 'app.client.version',
                       'app.realtime.trigger', 'app.flow.reason', 'app.flow.stage', 'app.flow.attempt']
            self.assertEqual([order['indexByName'][name] for name in columns], list(range(len(columns))))
            self.assertIn(tail, order['indexByName'])
            self.assertGreater(order['indexByName'][tail], order['indexByName']['app.flow.attempt'])
            self.assertEqual(order['excludeByName'], {'Trace Service': True, 'Trace Name': True, 'Name': True})
            self.assertEqual([t['id'] for t in self.panels[panel_id]['transformations']][:2], ['groupBy', 'sortBy'])

    def test_boundaries_are_stated_rather_than_inferred_from_an_empty_window(self):
        for panel_id, needed in ((74, ('Ready recovery', 'not measured', 'never a measured zero',
                                       'panel 75', 'panel 50', 'do not apply', 'not exact counts')),
                                 (75, ('failed', 'timeout', 'expected shutdowns', 'panel 74', 'panel 50',
                                       'do not apply', 'not exact counts'))):
            description = self.panels[panel_id]['description']
            for phrase in needed:
                self.assertIn(phrase, description)
            self.assertIn('unknown', description)
            self.assertIn('app.realtime.trigger', description)

    def test_panels_stay_inside_a_collapsed_global_row_behind_the_first_screen(self):
        row = self.panels[76]
        self.assertEqual(row['type'], 'row')
        self.assertTrue(row['collapsed'])
        self.assertIn('GLOBAL', row['title'])
        self.assertEqual([panel['id'] for panel in row['panels']], [74, 75, 77])
        # The first screen stays actions and quality, so these GLOBAL tables are
        # one expansion away like the other GLOBAL operator rows 53 and 65.
        first_screen = [panel['id'] for panel in self.dashboard['panels'] if panel['type'] != 'row']
        self.assertNotIn(74, first_screen)
        self.assertNotIn(75, first_screen)
        rows = [panel['gridPos']['y'] for panel in self.dashboard['panels'] if panel['type'] == 'row']
        self.assertEqual(rows, sorted(rows))
        self.assertEqual(rows[-1], row['gridPos']['y'])

    def test_projection_is_a_subset_of_the_generated_catalog_row(self):
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        row = next(signal for signal in catalog['signals'] if signal.get('source_name') == 'realtime.reconnect')
        selected = {field.lstrip('.') for field in SELECTED.split(',')}
        self.assertLessEqual(selected, set(row['attributes_or_labels']) | {'client.platform'})
        self.assertIn(74, [consumer['panel'] for consumer in row['consumers']])
        self.assertIn(75, [consumer['panel'] for consumer in row['consumers']])
        self.assertEqual(row['delivery']['runtime_status'], 'NOT_RUN')


if __name__ == '__main__':
    unittest.main()
