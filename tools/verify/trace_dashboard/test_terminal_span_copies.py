"""Stored transport copies must not appear as additional logical flow rows."""
import re
import unittest

from tools.verify.trace_dashboard.fixture import DashboardFixture


class TerminalSpanCopyViewsTest(DashboardFixture):
    def test_flow_views_group_identical_projected_rows_before_display(self):
        base_columns = {
            'traceIdHidden', 'Trace Service', 'Trace Name', 'Span ID',
            'Start time', 'Name', 'Duration', 'app.schema.version',
            'app.flow.record', 'app.flow.outcome', 'app.flow.attempt',
        }
        for panel_id in (41, 43, 48, 50, 74, 75):
            with self.subTest(panel=panel_id):
                panel = self.panels[panel_id]
                target = panel['targets'][0]
                self.assertEqual(target['tableType'], 'spans')
                transforms = panel.get('transformations', [])
                self.assertTrue(transforms)
                self.assertEqual(transforms[0]['id'], 'groupBy')
                fields = transforms[0]['options']['fields']
                projected = set(re.findall(r'\.([\w.]+)', target['query'].split('| select(')[-1]))
                self.assertTrue(base_columns | projected <= fields.keys())
                for field in fields.values():
                    self.assertEqual(field, {'operation': 'groupby', 'aggregations': []})
                self.assertIn('before grouping', panel['description'])
                if panel_id in (74, 75):
                    self.assertFalse({'user.id', 'session.id', 'app.visit.id'} & fields.keys())

    def test_distinct_trace_and_span_id_remain_independent_group_keys(self):
        for panel_id in (41, 43, 48, 50, 74, 75):
            with self.subTest(panel=panel_id):
                transforms = self.panels[panel_id].get('transformations', [])
                self.assertTrue(transforms)
                self.assertEqual(transforms[0]['id'], 'groupBy')
                fields = transforms[0]['options']['fields']
                self.assertIn('traceIdHidden', fields)
                self.assertIn('Span ID', fields)
                self.assertIn('app.flow.attempt', fields)
                self.assertIn('app.flow.outcome', fields)


if __name__ == '__main__':
    unittest.main()
