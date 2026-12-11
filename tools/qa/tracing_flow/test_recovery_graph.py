"""Synthetic negative controls for receiver identity, missing edges and recovery outcome."""
import unittest
from unittest.mock import patch
from types import SimpleNamespace

from .realtime_recovery import stop_collector

from .recovery_graph import check_graph
from .test_kick_graph import attrs, batch, encoded


class RecoveryGraph(unittest.TestCase):
    def setUp(self):
        self.markers = ['before-canary', 'offline-canary', 'after-canary']
        self.receipt = dict(actor='other-account', receiver='admin', sent=['id-one', 'id-two', 'id-three'],
                            recovery=dict(visit='example-visit', flow='example-flow', attempt='2',
                                          traceparent='00-' + 'ab' * 16 + '-' + '01' * 8 + '-01'))
        fields = {'app.visit.id': 'example-visit', 'app.flow.id': 'example-flow', 'app.flow.name': 'realtime.reconnect',
                  'app.flow.attempt': 2, 'app.flow.stage': 'ready', 'app.flow.record': 'terminal',
                  'app.flow.outcome': 'success', 'session.id': 'one-session', 'user.id': 'admin'}

        def span(name, index, **values):
            return dict(name=name, traceId=encoded('ab' * 16), spanId=encoded(f'0{index}' * 8),
                        parentSpanId=encoded(f'0{index-1}' * 8), attributes=attrs(**values))

        self.client = span('realtime.reconnect', 1, **fields, **{'app.provenance': 'client_observed',
                           'app.realtime.trigger': 'offline', 'app.realtime.recovery.duration_ms': 1700})
        self.client.pop('parentSpanId')
        checkpoints = []
        for i, record, stage in [(4, 'start', 'intent'), (5, 'checkpoint', 'ready')]:
            values = {**fields, 'app.flow.record': record, 'app.flow.stage': stage,
                      'app.provenance': 'client_observed', 'app.flow.outcome': 'unknown'}
            child = span('realtime.reconnect', i, **values)
            child['parentSpanId'] = self.client['spanId']
            checkpoints.append(child)
        self.upgrade = span('GET /api/v1/realtime', 2, **fields, **{'app.provenance': 'server_confirmed', 'http.response.status_code': 101})
        self.ready = span('realtime.connect.ready', 3, **fields, **{'app.provenance': 'server_confirmed'})
        self.doc = dict(batches=[batch('web', self.client, *checkpoints), batch('api', self.upgrade, self.ready)])

    def verify(self):
        return check_graph(self.receipt, self.markers, self.doc)

    def test_graph(self):
        self.assertEqual(self.verify(), 1700)

    def test_missing_handshake(self):
        self.ready['parentSpanId'] = self.client['spanId']
        with self.assertRaisesRegex(ValueError, 'missing-ready'):
            self.verify()

    def test_duplicate_handshake(self):
        self.doc['batches'].append(batch('api', self.ready))
        with self.assertRaisesRegex(ValueError, 'missing-ready'):
            self.verify()

    def test_content(self):
        for value in self.markers + self.receipt['sent'] + [self.receipt['actor']]:
            self.doc['unexpected'] = [{'value': value}]
            with self.assertRaisesRegex(RuntimeError, 'private message'):
                self.verify()

    def test_mutations(self):
        for target, key, value, reason in [
            ('ready', 'app.flow.id', 'other', 'wrong-flow'),
            ('ready', 'session.id', 'other-session', 'wrong-principal'),
            ('ready', 'user.id', 'other-user', 'wrong-principal'),
            ('ready', 'app.flow.outcome', 'failed', 'wrong-terminal'),
            ('ready', 'app.provenance', 'client_observed', 'wrong-attempt'),
            ('upgrade', 'app.visit.id', 'other', 'wrong-visit'),
            ('client', 'app.realtime.trigger', 'other', 'unexpected-trigger'),
            ('client', 'app.flow.attempt', 3, 'wrong-attempt'),
            ('client', 'app.realtime.recovery.duration_ms', -1, 'invalid-duration'),
            ('upgrade', 'http.response.status_code', 200, 'upgrade-status'),
        ]:
            with self.subTest(key=key):
                self.setUp()
                values = getattr(self, target)['attributes']
                item = next(item for item in values if item['key'] == key)
                item.update(attrs(**{key: value})[0])
                with self.assertRaisesRegex(ValueError, reason):
                    self.verify()

class CollectorOwnership(unittest.TestCase):
    @patch('tools.qa.tracing_flow.realtime_recovery.output')
    def test_foreign_container(self, output):
        stack = SimpleNamespace(owner='fixture', resources=[])
        with self.assertRaisesRegex(RuntimeError, 'not in this fixture'):
            stop_collector(stack)
        output.assert_not_called()
        stack.resources.append(('container', 'fixture-collector'))
        output.side_effect = ['a' * 64, 'other']
        with self.assertRaisesRegex(RuntimeError, 'owner mismatch'):
            stop_collector(stack)
        self.assertEqual(output.call_count, 2)
        self.assertTrue(all(call.args[1] == 'inspect' for call in output.call_args_list))
