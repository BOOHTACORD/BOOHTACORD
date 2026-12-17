"""Screen preview worker metrics retain their exact producer and consumer boundaries."""
import json
import unittest

from .build import ROOT, build
from .labels import otel_labels


class PreviewCaptureCatalogTest(unittest.TestCase):
    def test_capture_poll_outcomes_and_duration_have_versioned_consumers(self):
        names = {
            'boohtacord.screen.preview.capture.operations': 29,
            'boohtacord.screen.preview.capture.duration': 30,
        }
        catalog = {row['source_name']: row for row in build()['signals']}
        dashboard = json.loads((ROOT / 'docker/observability/dashboards/media-qoe.json').read_text(encoding='utf-8'))
        panels = {panel['id']: panel for panel in dashboard['panels']}
        for name, panel_id in names.items():
            with self.subTest(name=name):
                self.assertEqual(otel_labels(name), ['outcome'])
                self.assertEqual(catalog[name]['attributes_or_labels'], ['outcome'])
                self.assertEqual(catalog[name]['delivery']['runtime_status'], 'NOT_RUN')
                self.assertTrue(any(consumer.get('panel') == panel_id for consumer in catalog[name]['consumers']))
                expression = panels[panel_id]['targets'][0]['expr']
                self.assertIn('job="boohtacord-otel-metrics"', expression)
                self.assertIn('service_version', expression)
                self.assertIn('service_instance_id', expression)
                self.assertIn('outcome', expression)
                self.assertNotIn('vector(0)', expression)
                self.assertEqual(panels[panel_id]['fieldConfig']['defaults']['noValue'], 'Unknown / no measurement')
        self.assertIn('> 0', panels[30]['targets'][0]['expr'])
        self.assertRaises(ValueError, otel_labels, 'boohtacord.screen.preview.capture.unknown')
