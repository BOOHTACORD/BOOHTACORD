"""Protect the distinction between an unsampled trace and a broken datasource."""
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from tools.qa.tracing_flow.sampling.readback import observe_unsampled
from tools.qa.tracing_flow.test_kick_graph import attrs, batch, encoded


class UnsampledTests(unittest.TestCase):
    def setUp(self):
        self.control = {'trace': 'ab' * 16, 'parent': '11' * 8}
        self.unsampled = 'cd' * 16
        self.receipt = {'samplingControl': self.control,
                        'recovery': {'traceparent': f"00-{self.unsampled}-{'12' * 8}-00"}}
        span = {'name': 'GET /api/v1/me', 'traceId': encoded(self.control['trace']),
                'parentSpanId': encoded(self.control['parent']),
                'attributes': attrs(**{'http.response.status_code': 200})}
        self.doc = {'batches': [batch('api', span)]}

    @patch('tools.qa.tracing_flow.sampling.readback.time.sleep')
    @patch('tools.qa.tracing_flow.sampling.readback.read_trace')
    def test_requires_two_targeted_absences(self, read, _sleep):
        missing = HTTPError('', 404, 'missing trace', None, None)
        read.side_effect = [self.doc, missing, missing]
        observe_unsampled(self.receipt, 'fixture-password')
        self.assertEqual([call.args[0] for call in read.call_args_list],
                         [self.control['trace'], self.unsampled, self.unsampled])

    @patch('tools.qa.tracing_flow.sampling.readback.read_trace')
    def test_unavailable_datasource_fails(self, read):
        read.side_effect = [self.doc, HTTPError('', 503, 'unavailable', None, None)]
        with self.assertRaises(HTTPError):
            observe_unsampled(self.receipt, 'fixture-password')
