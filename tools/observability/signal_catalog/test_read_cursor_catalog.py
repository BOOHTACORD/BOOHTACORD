"""Read-cursor diagnostics expose only bounded source contracts."""
import unittest

from .build import build
from .labels import otel_labels


class ReadCursorCatalogTest(unittest.TestCase):
    def test_cursor_counter_and_event_have_no_resource_id_labels(self):
        self.assertEqual(otel_labels('boohtacord.read_cursor.unavailable'), [])
        rows = build()['signals']
        self.assertEqual(sum(row['source_name'] == 'app.channel.read_cursor.unavailable' for row in rows), 1)
        catalog = {row['source_name']: row for row in rows}
        counter = catalog['boohtacord.read_cursor.unavailable']
        self.assertEqual(counter['attributes_or_labels'], [])
        self.assertTrue(any(row.get('panel') == 66 for row in counter['consumers']))
        event = catalog['app.channel.read_cursor.unavailable']
        self.assertEqual(event['delivery']['runtime_status'], 'NOT_RUN')
