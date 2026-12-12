"""The catalog reflects reviewed relay labels and reconnect context."""
import unittest

from .build import build
from .labels import otel_labels


class RelayCatalogTest(unittest.TestCase):
    def test_metrics_and_reconnect_fields_have_reviewed_bounded_contracts(self):
        catalog = {row['source_name']: row for row in build()['signals']}
        for name in ('boohtacord.screen.telemetry.relay.operations', 'boohtacord.screen.telemetry.relay.duration'):
            self.assertEqual(catalog[name]['attributes_or_labels'], ['outcome'])
            self.assertEqual(catalog[name]['delivery']['runtime_status'], 'NOT_RUN')
        self.assertTrue(any(c.get('panel') == 26 for c in catalog['boohtacord.screen.telemetry.relay.operations']['consumers']))
        self.assertIn('app.realtime.trigger', catalog['realtime.reconnect']['attributes_or_labels'])
        self.assertNotIn('app.realtime.trigger', catalog['voice.join']['attributes_or_labels'])
        background_panels = {row.get('panel') for row in catalog['voice.background']['consumers']}
        self.assertTrue({41, 42, 43, 48, 50}.issubset(background_panels))
        self.assertNotIn(44, background_panels)
        with self.assertRaises(ValueError):
            otel_labels('boohtacord.screen.telemetry.relay.unknown')
