"""Regression cases for incomplete and foreign sampling evidence."""
import unittest

from tools.qa.tracing_flow import test_recovery_graph
from tools.qa.tracing_flow.sampling.partial_graph import verify_client_only


class ClientOnlyGraphTests(unittest.TestCase):
    def setUp(self):
        self.fixture = test_recovery_graph.RecoveryGraph()
        self.fixture.setUp()
        samples = self.fixture.doc['batches']
        self.doc = {'batches': [samples[0]]}

    def verify(self):
        return verify_client_only(self.fixture.receipt, self.fixture.markers, self.doc)

    def test_exact_client_only_graph(self):
        self.assertEqual(self.verify(), 1700)

    def test_api_span_rejected(self):
        self.doc = self.fixture.doc
        with self.assertRaises(ValueError):
            self.verify()

    def test_wrong_terminal_rejected(self):
        original = self.fixture.receipt['recovery']['traceparent']
        self.fixture.receipt['recovery']['traceparent'] = original.replace('-0101010101010101-', '-aaaaaaaaaaaaaaaa-')
        with self.assertRaises(ValueError):
            self.verify()

    def test_missing_checkpoint_rejected(self):
        self.doc['batches'][0]['scopeSpans'][0]['spans'].pop()
        with self.assertRaises(ValueError):
            self.verify()

    def test_foreign_principal_rejected(self):
        self.fixture.receipt['receiver'] = 'another-receiver'
        with self.assertRaises(ValueError):
            self.verify()
