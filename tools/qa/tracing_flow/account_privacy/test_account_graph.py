"""Regression cases for held batch and account identity isolation."""
import unittest

from tools.qa.tracing_flow.account_privacy.account_graph import check_trace
from tools.qa.tracing_flow.message_graph import ROUTES
from tools.qa.tracing_flow.test_kick_graph import attrs, batch, encoded


class HeldTraceTests(unittest.TestCase):
    def setUp(self):
        self.trace = 'cc' * 16
        self.client = 'dd' * 8
        self.entry = dict(key=f'00-{self.trace}-{self.client}-01', user='principal-a', session='session-a')
        self.own = {'user.id': 'principal-a', 'session.id': 'session-a', 'app.visit.id': 'visit-a'}
        self.web = self.span('api.request', self.client, '', self.own)
        self.server = self.span(ROUTES['text'][0], '11' * 8, self.client,
                                {**self.own, 'http.response.status_code': 201})
        self.store = self.span('message.store', '22' * 8, '11' * 8,
                               {**self.own, 'app.storage.result': 'committed'})
        self.doc = {'batches': [batch('api', self.server, self.store)]}

    def span(self, name, key, parent, fields):
        return dict(name=name, traceId=encoded(self.trace), spanId=encoded(key),
                    parentSpanId=encoded(parent), attributes=attrs(**fields))

    def verify(self):
        return check_trace(self.entry, self.doc, ['synthetic-marker'], 'principal-b', held=True)

    def test_exact_held_trace(self):
        self.assertEqual(self.verify(), 'visit-a')

    def test_browser_span_leak_rejected(self):
        self.doc['batches'].append(batch('web', self.web))
        with self.assertRaisesRegex(RuntimeError, 'held-browser-span-exported'):
            self.verify()

    def test_foreign_principal_rejected(self):
        self.store['attributes'] = attrs(**{**self.own, 'user.id': 'principal-b'})
        with self.assertRaisesRegex(RuntimeError, 'private-content-in-trace'):
            self.verify()

    def test_cross_visit_rejected(self):
        self.store['attributes'] = attrs(**{**self.own, 'app.visit.id': 'visit-b'})
        with self.assertRaisesRegex(ValueError, 'wrong-visit'):
            self.verify()
