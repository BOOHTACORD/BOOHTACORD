"""Check linked timeout lineage and distinguish cancellation from timeout."""
import copy
import unittest

from tools.qa.tracing_flow.screen_media import test_screen_graph
from tools.qa.tracing_flow.screen_media.screen_checks import VIEW, VIEW_TIMEOUT
from tools.qa.tracing_flow.screen_media.screen_graph import validate
from tools.qa.tracing_flow.test_kick_graph import attrs, encoded


def field(span, name, value):
    values = span['attributes']
    values[:] = [item for item in values if item['key'] != name]
    values.extend(attrs(**{name: value}))


class FirstFrameGraphTests(unittest.TestCase):
    def setUp(self):
        fixture = test_screen_graph.ScreenGraph()
        fixture.setUp()
        self.docs, self.receipt = fixture.docs, fixture.receipt
        self.receipt['firstFrameRetry'] = {'framesAtRelease': 0}
        keys = self.receipt['terminals'][1]
        view = keys[VIEW]
        timeout = 'cc' * 16
        keys[VIEW_TIMEOUT] = {'trace': timeout, 'id': view['id']}
        self.docs[timeout] = copy.deepcopy(self.docs[view['trace']])
        attempts = self.docs[timeout]['batches'][0]['scopeSpans'][0]['spans']
        attempts[:] = [span for span in attempts if not any(
            x['key'] == 'app.flow.stage' and x['value'].get('stringValue') in ('decoded', 'track')
            for x in span['attributes'])]
        for span in attempts:
            span['traceId'] = encoded(timeout)
        self.timeout_root = attempts[0]
        field(self.timeout_root, 'app.flow.outcome', 'timeout')
        field(self.timeout_root, 'app.flow.reason', 'deadline')
        self.success = self.docs[view['trace']]['batches'][0]['scopeSpans'][0]['spans']
        for span in self.success:
            field(span, 'app.flow.attempt', 2)

    def verify(self):
        validate(self.receipt, self.docs.__getitem__)

    def test_exact_parent_flow(self):
        self.verify()

    def test_cancelled_operation_is_not_timeout(self):
        field(self.timeout_root, 'app.flow.outcome', 'cancelled')
        with self.assertRaisesRegex(ValueError, 'terminal'):
            self.verify()

    def test_requires_shared_flow(self):
        for span in self.success:
            field(span, 'app.flow.id', 'other-flow')
        with self.assertRaisesRegex(ValueError, 'unlinked-first-frame-retry'):
            self.verify()
