"""Cross-tab negative controls for exact visit, flow and server graph joins."""
import copy
import hashlib
import unittest

from ..message_graph import ROUTES
from ..test_kick_graph import attrs, batch, encoded
from .tabs_flow import verify_rows
from .tabs_graph import check_scopes, entries


def trace(seed, visit, flow):
    trace_id = f'{seed:02x}' * 16
    ids = [f'{seed + index:02x}' * 8 for index in range(5)]
    identity = {'user.id': 'same-user', 'session.id': 'a' * 32,
                'app.visit.id': visit, 'app.flow.id': flow}

    def span(index, name, **values):
        return dict(name=name, traceId=encoded(trace_id), spanId=encoded(ids[index]),
                    parentSpanId=encoded(ids[index - 1]), attributes=attrs(**identity, **values))

    route, event = ROUTES['text']
    api = span(2, route, **{'http.route': route, 'http.response.status_code': 201})
    api['events'] = [dict(name=event), *[
        dict(name='app.server.stage', attributes=attrs(**{'app.flow.stage': stage, 'app.flow.outcome': 'success'}))
        for stage in ('commit', 'dispatch')]]
    outcome = {'app.flow.outcome': 'success', 'app.provenance': 'server_confirmed'}
    store = span(4, 'message.store', **outcome, **{'app.storage.result': 'committed'})
    doc = dict(batches=[batch('web', span(1, 'api.request')),
                        batch('api', api, span(3, 'message.send.server', **outcome), store)])
    entry = dict(id=f'row-id-{seed}', key=f'00-{trace_id}-{ids[1]}-01', user='same-user', session='a' * 32)
    return entry, doc


class TabsGraph(unittest.TestCase):
    def setUp(self):
        first, one = trace(17, 'b' * 32, 'c' * 32)
        second, two = trace(23, 'd' * 32, 'e' * 32)
        self.receipt = dict(first=first, second=second)
        self.docs = (one, two)
        self.markers = ('local-message-one', 'local-message-two')

    def test_scopes_and_rows(self):
        check_scopes(self.receipt, self.docs, self.markers)
        pair, _ = entries(self.receipt)
        rows = [dict(id=entry['id'], actor=entry['user'], digest=hashlib.sha256(marker.encode()).hexdigest())
                for entry, marker in zip(pair, self.markers, strict=True)]
        verify_rows(pair, self.markers, rows[::-1])
        with self.assertRaisesRegex(ValueError, 'unexpected-message-count'):
            verify_rows(pair, self.markers, [rows[0], rows[0]])

    def test_shared_visit_or_flow_rejected(self):
        for visit, flow in (('b' * 32, 'e' * 32), ('d' * 32, 'c' * 32)):
            with self.subTest(visit=visit, flow=flow), self.assertRaisesRegex(ValueError, 'cross-tab-scope-reuse'):
                _, other = trace(23, visit, flow)
                check_scopes(self.receipt, (self.docs[0], other), self.markers)

    def test_foreign_trace_or_principal_rejected(self):
        with self.assertRaisesRegex(ValueError, 'foreign-trace'):
            check_scopes(self.receipt, self.docs[::-1], self.markers)
        self.receipt['second']['session'] = 'f' * 32
        with self.assertRaisesRegex(ValueError, 'different-sessions'):
            check_scopes(self.receipt, self.docs, self.markers)

    def test_private_values_rejected(self):
        for private in (*self.markers, self.receipt['second']['id']):
            altered = copy.deepcopy(self.docs[0])
            altered['unexpected'] = {'nested': [private]}
            with self.assertRaisesRegex(RuntimeError, 'private content'):
                check_scopes(self.receipt, (altered, self.docs[1]), self.markers)
