"""Synthetic negative controls for the two real message journeys."""
import hashlib
import unittest

from .message_delivery import verify_rows
from .message_graph import ROUTES, check_graph, check_login
from .test_kick_graph import attrs, batch, encoded


class MessageGraph(unittest.TestCase):
    def setUp(self):
        self.markers = dict(text='channel-canary', dm='direct-canary')
        self.receipt = dict(actor='sender', receiver='recipient', dmID='d', textID='t')
        self.rows = []
        for kind, marker in self.markers.items():
            self.rows.append(dict(kind=kind, id=kind[0], actor='sender', receiver='recipient',
                                  digest=hashlib.sha256(marker.encode()).hexdigest()))
        self.receipt['dm'] = '00-' + 'ab' * 16 + '-' + '01' * 8 + '-01'
        route, event = ROUTES['dm']
        identity = {'user.id': 'sender', 'session.id': 'bound'}
        outcome = {'app.flow.outcome': 'success', 'app.provenance': 'server_confirmed'}

        def span(name, index, **values):
            return dict(name=name, traceId=encoded('ab' * 16), spanId=encoded(f'0{index}' * 8),
                        parentSpanId=encoded(f'0{index-1}' * 8), attributes=attrs(**values))

        client = span('api.request', 1)
        self.post = span(route, 2, **identity, **{'http.route': route, 'http.response.status_code': 201})
        self.post['events'] = [dict(name=event)] + [
            dict(name='app.server.stage', attributes=attrs(**outcome, **{'app.flow.stage': stage}))
            for stage in ('commit', 'dispatch')]
        self.send = span('message.send.server', 3, **identity, **outcome)
        self.store = span('message.store', 4, **identity, **outcome, **{'app.storage.result': 'committed'})
        self.doc = dict(batches=[batch('web', client), batch('api', self.post, self.send, self.store)])

    def verify(self):
        return check_graph('dm', self.receipt, self.doc, self.markers)

    def test_graph(self):
        self.assertEqual(self.verify(), 'bound')
        verify_rows(self.rows, self.receipt, self.markers)

    def test_wrong_recipient(self):
        self.rows[1]['receiver'] = 'third'
        with self.assertRaisesRegex(ValueError, 'unexpected recipient'):
            verify_rows(self.rows, self.receipt, self.markers)

    def test_swapped_payloads(self):
        self.rows[1]['digest'] = self.rows[0]['digest']
        with self.assertRaisesRegex(ValueError, 'stored message mismatch'):
            verify_rows(self.rows, self.receipt, self.markers)

    def test_privacy(self):
        for secret in (*self.markers.values(), self.receipt['receiver']):
            self.doc['unexpected'] = {'nested': [secret]}
            with self.assertRaisesRegex(RuntimeError, 'private content'):
                self.verify()

    def test_missing_dispatch(self):
        self.post['events'].pop()
        with self.assertRaisesRegex(ValueError, 'missing-commit'):
            self.verify()

    def test_wrong_parent(self):
        self.store['parentSpanId'] = self.post['spanId']
        with self.assertRaisesRegex(ValueError, 'missing-server-edge'):
            self.verify()

    def test_other_session(self):
        self.send['attributes'][1]['value']['stringValue'] = 'other'
        with self.assertRaisesRegex(ValueError, 'wrong-session'):
            self.verify()

    def test_replay(self):
        self.store['attributes'][-1]['value']['stringValue'] = 'replayed'
        with self.assertRaisesRegex(ValueError, 'not-committed'):
            self.verify()

    def test_login(self):
        route = 'POST /api/v1/auth/login'
        post = dict(name=route, traceId=encoded('ab' * 16), parentSpanId=encoded('01' * 8),
                    attributes=attrs(**{'http.response.status_code': 204}),
                    events=[dict(name='app.auth.signed_in')])
        doc = dict(batches=[batch('api', post)])
        check_login(self.receipt['dm'], doc, self.markers)
        post['events'].clear()
        with self.assertRaisesRegex(ValueError, 'login-outcome'):
            check_login(self.receipt['dm'], doc, self.markers)
        post['parentSpanId'] = encoded('02' * 8)
        with self.assertRaisesRegex(ValueError, 'login-edge'):
            check_login(self.receipt['dm'], doc, self.markers)
