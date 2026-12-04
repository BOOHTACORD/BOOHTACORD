"""AFK metric labels and consumer stay bounded and source-linked."""
import unittest

from .build import build
from .labels import otel_labels


class AFKCatalogTest(unittest.TestCase):
    def test_afk_outcome_is_bounded_and_has_a_dashboard_consumer(self):
        name = 'boohtacord.voice.afk.transitions'
        self.assertEqual(otel_labels(name), ['outcome'])
        rows = [row for row in build()['signals'] if row['source_name'] == name]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['attributes_or_labels'], ['outcome'])
        self.assertTrue(any(consumer.get('panel') == 68 for consumer in rows[0]['consumers']))
        self.assertEqual(rows[0]['delivery']['runtime_status'], 'NOT_RUN')
