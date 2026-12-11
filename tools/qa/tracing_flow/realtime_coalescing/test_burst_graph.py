"""Negative controls for collecting two validated causes in one receiver flow."""
import copy
import unittest

from ..test_kick_graph import attrs, batch, encoded
from ..two_tabs.test_tabs_graph import trace
from .burst_graph import validate


class BurstGraph(unittest.TestCase):
    def setUp(self):
        first, one = trace(17, 'b' * 32, 'c' * 32)
        second, two = trace(23, 'd' * 32, 'e' * 32)
        self.markers = ('local-canary-one', 'local-canary-two')
        self.pair = [(entry['key'].split('-')[1], f'{seed + 4:02x}' * 8)
                     for entry, seed in zip((first, second), (17, 23), strict=True)]
        self.key = dict(trace='cd' * 16, id='ef' * 8)
        self.root = dict(name='realtime.process', traceId=encoded(self.key['trace']), spanId=encoded(self.key['id']),
                         attributes=attrs(**{'user.id': 'other-user', 'session.id': 'f' * 32,
                                              'app.flow.record': 'terminal', 'app.flow.outcome': 'success'}))
        self.root['links'] = [dict(traceId=encoded(trace_id), spanId=encoded(span_id),
                                   attributes=attrs(**{'app.provenance': 'server_confirmed'}))
                              for trace_id, span_id in self.pair]
        checkpoints = [
            dict(name='realtime.process', traceId=self.root['traceId'], spanId=encoded(f'0{i}' * 8),
                 parentSpanId=self.root['spanId'], attributes=attrs(**{'app.flow.record': 'checkpoint',
                                                                     'app.flow.stage': stage}))
            for i, stage in enumerate(('refresh', 'render'), 1)
        ]
        self.docs = {self.pair[0][0]: one, self.pair[1][0]: two,
                     self.key['trace']: dict(batches=[batch('web', self.root, *checkpoints)])}
        self.receipt = dict(actor='same-user', target='other-user', rendered=self.key,
                            sent=[dict(id=item['id'], traceparent=item['key']) for item in (first, second)],
                            messages=[dict(id=item['id'], traceId=pair[0], spanId=pair[1])
                                      for item, pair in zip((first, second), self.pair, strict=True)])

    def test_exact_batch(self):
        validate(self.receipt, self.markers, self.docs.__getitem__)

    def test_duplicate_link(self):
        self.root['links'][1] = copy.deepcopy(self.root['links'][0])
        with self.assertRaisesRegex(ValueError, 'wrong-two-cause-links'):
            validate(self.receipt, self.markers, self.docs.__getitem__)

    def test_relay_provenance(self):
        self.root['links'][0]['attributes'] = attrs(**{'app.provenance': 'client_observed'})
        with self.assertRaisesRegex(ValueError, 'unverified-or-unsanitized-link'):
            validate(self.receipt, self.markers, self.docs.__getitem__)

    def test_wrong_commit_cause(self):
        self.receipt['messages'][0]['spanId'] = '00' * 8
        with self.assertRaisesRegex(ValueError, 'missing-server-cause'):
            validate(self.receipt, self.markers, self.docs.__getitem__)

    def test_leaked_canary(self):
        self.docs[self.key['trace']]['unexpected'] = {'nested': [self.markers[1]]}
        with self.assertRaisesRegex(RuntimeError, 'private-content'):
            validate(self.receipt, self.markers, self.docs.__getitem__)
