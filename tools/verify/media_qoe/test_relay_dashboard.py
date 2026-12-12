"""Relay outcomes must not imply viewer delivery or an available zero."""
import json
import unittest
from pathlib import Path


class RelayDashboardTest(unittest.TestCase):
    def test_outcomes_are_global_bounded_and_delivery_is_unproven(self):
        root = Path(__file__).resolve().parents[3]
        dashboard = json.loads((root / 'docker/observability/dashboards/media-qoe.json').read_text(encoding='utf-8'))
        panel = next(p for p in dashboard['panels'] if p['id'] == 26)
        query = panel['targets'][0]['expr']
        self.assertIn('boohtacord_screen_telemetry_relay_operations_total', query)
        self.assertIn('outcome', query)
        self.assertNotIn('or vector(0)', query)
        self.assertIn('GLOBAL', panel['title'])
        self.assertIn('not viewer delivery', panel['description'])
        self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'Unknown / no measurement')
