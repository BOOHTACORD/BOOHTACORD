"""Check exact terminal classification after a bounded relay retry."""
import base64
import unittest
from unittest.mock import patch

from tools.qa.tracing_flow.collector_outage.read_windows import lookup_terminal

TRACE = 'a' * 32
SPAN = 'b' * 16
TERMINAL = {'trace': TRACE, 'id': SPAN}
ACTOR = 'qa-actor'


def attr(name, value):
    return {'key': name, 'value': {'stringValue': value}}


def b64(value):
    return base64.b64encode(bytes.fromhex(value)).decode('ascii')


def terminal(**changes):
    return {'traceId': b64(TRACE), 'spanId': b64(SPAN), 'name': 'message.send',
            'attributes': [attr('user.id', ACTOR), attr('app.flow.record', 'terminal'),
                           attr('app.flow.outcome', 'success')], **changes}


class ReadWindowsTests(unittest.TestCase):
    def lookup(self, spans):
        doc = {'batches': [{'resource': {'attributes': [attr('service.name', 'boohtacord/web')]},
                            'scopeSpans': [{'spans': spans}]}]}
        with patch('tools.qa.tracing_flow.collector_outage.read_windows.read_trace', return_value=doc):
            return lookup_terminal(TERMINAL, '', actor=ACTOR)

    def test_exact_duplicate_copies_are_counted(self):
        self.assertEqual(self.lookup([terminal(), terminal()]), 'stored:2')

    def test_incomplete_graph_can_lack_the_exact_terminal(self):
        other = dict(terminal(), spanId=b64('c' * 16), name='api.receive')
        self.assertEqual(self.lookup([other]), 'absent')

    def test_conflicting_copies_are_rejected(self):
        with self.assertRaisesRegex(RuntimeError, 'conflicting-outage-terminal-copies'):
            self.lookup([terminal(startTimeUnixNano='100'), terminal(startTimeUnixNano='101')])
