"""Check that only bounded, viewer-owned export health satisfies the receipt."""
import unittest

from tools.qa.tracing_flow.telemetry_limit.health_graph import check_health
from tools.qa.tracing_flow.test_kick_graph import attrs, batch, encoded


class ExportHealthTests(unittest.TestCase):
    def setUp(self):
        self.key = {'trace': 'ab' * 16, 'spanId': '12' * 8}
        self.values = {'session.id': 'session', 'app.visit.id': 'visit',
                       'app.export.queued': 128, 'app.export.retried': 2, 'app.export.dropped': 1}

    def verify(self):
        span = {'name': 'telemetry.export.health', 'traceId': encoded(self.key['trace']),
                'spanId': encoded(self.key['spanId']), 'attributes': attrs(**self.values)}
        receipt = {'recovery': {'visit': 'visit'}}
        return check_health(self.key, {'batches': [batch('web', span)]}, receipt, 'session')

    def test_owned_health(self):
        self.assertEqual(self.verify(), {'queued': 128, 'retried': 2, 'dropped': 1})

    def test_foreign_visit(self):
        self.values['app.visit.id'] = 'another-visit'
        with self.assertRaisesRegex(ValueError, 'wrong-health-owner'):
            self.verify()

    def test_unbounded_queue_rejected(self):
        self.values['app.export.queued'] = 129
        with self.assertRaisesRegex(ValueError, 'incomplete-export-health'):
            self.verify()
