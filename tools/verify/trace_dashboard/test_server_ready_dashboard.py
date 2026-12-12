"""Server-confirmed realtime ready spans stay a global, identity-free server view."""
import json
import pathlib
import unittest

from tools.verify.trace_dashboard.fixture import DashboardFixture

ROOT = pathlib.Path(__file__).resolve().parents[3]
SELECTED = '.app.flow.outcome,.app.flow.reason,resource.service.version'
QUERY = ('{ resource.service.name = "boohtacord-api" && name = "realtime.connect.ready" '
         '&& .app.schema.version = 1 && .app.flow.record = "terminal" && .app.flow.stage = "ready" '
         '&& .app.provenance = "server_confirmed" } | select(' + SELECTED + ')')


class ServerReadyDashboardTest(DashboardFixture):
    def test_server_ready_projection_is_exact_and_identity_free(self):
        panel = self.panels[77]
        self.assertIn('GLOBAL', panel['title'])
        self.assertEqual(panel['type'], 'table')
        self.assertEqual(panel['datasource']['uid'], 'boohtacord_tempo')
        target = panel['targets'][0]
        self.assertEqual(target['queryType'], 'traceql')
        self.assertEqual(target['tableType'], 'spans')
        self.assertEqual(target['limit'], 500)
        self.assertEqual(target['spss'], 20)
        self.assertEqual(target['query'], QUERY)
        self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'unknown')
        for identity in ('user.id', 'session.id', 'app.visit.id', 'app.flow.id', 'app.media.session.id'):
            self.assertNotIn(identity, target['query'])

    def test_all_server_outcome_classes_stay_rows_and_newest_first(self):
        query = self.panels[77]['targets'][0]['query']
        # No outcome filter: success, rejected and failed rows stay visible side
        # by side and only the terminal record filter narrows the scan.
        self.assertNotIn('.app.flow.outcome =', query)
        self.assertNotIn('.app.flow.outcome =~', query)
        transformations = self.panels[77]['transformations']
        self.assertEqual([t['id'] for t in transformations][0], 'sortBy')
        self.assertEqual(next(t for t in transformations if t['id'] == 'sortBy')['options']['sort'],
                         [{'field': 'Start time', 'desc': True}])
        order = next(t for t in transformations if t['id'] == 'organize')['options']
        columns = ['Start time', 'app.flow.outcome', 'app.flow.reason', 'service.version']
        self.assertEqual([order['indexByName'][name] for name in columns], list(range(len(columns))))
        self.assertEqual(order['indexByName']['Duration'], 4)
        self.assertNotIn('Span ID', order['indexByName'])
        self.assertEqual(order['excludeByName'], {'Trace Service': True, 'Trace Name': True, 'Name': True,
                                                  'Span ID': True, 'Trace ID': True, 'service.name': True,
                                                  'app.provenance': True, 'app.flow.record': True,
                                                  'app.flow.stage': True, 'app.schema.version': True})

    def test_short_column_headers_rename_the_projected_fields(self):
        overrides = {o['matcher']['options']: {p['id']: p['value'] for p in o['properties']}
                     for o in self.panels[77]['fieldConfig']['overrides']}
        self.assertEqual(overrides['app.flow.outcome']['displayName'], 'Outcome')
        self.assertEqual(overrides['app.flow.reason']['displayName'], 'Reason')
        self.assertEqual(overrides['service.version']['displayName'], 'Server version')

    def test_description_states_server_boundaries_and_points_to_client_panels(self):
        description = self.panels[77]['description']
        for phrase in ('sampled', 'unknown', 'do not apply', 'success', 'completes the server handshake',
                       'replay', 'presence', 'permission_denied', 'dependency', 'panel 74', 'panel 75',
                       'upgrade', 'roster', 'connection.ready'):
            self.assertIn(phrase, description)

    def test_panel_stays_inside_the_collapsed_global_row_behind_the_first_screen(self):
        row = self.panels[76]
        self.assertTrue(row['collapsed'])
        self.assertEqual([panel['id'] for panel in row['panels']], [74, 75, 77])
        grid = self.panels[77]['gridPos']
        self.assertEqual((grid['h'], grid['w'], grid['x'], grid['y']), (7, 24, 0, 53))
        first_screen = [panel['id'] for panel in self.dashboard['panels'] if panel['type'] != 'row']
        self.assertNotIn(77, first_screen)

    def test_projection_is_a_subset_of_the_generated_catalog_row(self):
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        row = next(signal for signal in catalog['signals'] if signal.get('source_name') == 'realtime.connect.ready')
        parent = next(signal for signal in catalog['signals'] if signal.get('source_name') == 'realtime.connect')
        self.assertNotIn(77, [consumer['panel'] for consumer in parent['consumers']])
        selected = {field[1:] for field in SELECTED.split(',') if field.startswith('.')}
        self.assertLessEqual(selected, set(row['attributes_or_labels']))
        self.assertIn(77, [consumer['panel'] for consumer in row['consumers']])


if __name__ == '__main__':
    unittest.main()