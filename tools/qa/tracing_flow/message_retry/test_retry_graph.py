"""Regression cases for causality on sender retry and receiver render."""
import hashlib
import unittest

from tools.qa.tracing_flow.message_retry.direct_retry import check_rows
from tools.qa.tracing_flow.message_retry.retry_graph import DIRECT_LOOKUP, DIRECT_POST, LOOKUP, POST, validate
from tools.qa.tracing_flow.test_kick_graph import attrs, batch, encoded


class RetryGraphTests(unittest.TestCase):
    def setUp(self):
        old, retry, receiver = ('aa' * 16, 'bb' * 16, 'cc' * 16)
        root, request, server = ('01' * 8, '02' * 8, '03' * 8)
        cause = {'trace_id': old, 'span_id': server, 'reference': 'private-causal-reference'}
        self.receipt = {
            'actor': 'sender-account', 'target': 'receiver-account', 'cause': cause,
            'first': {'traceparent': f'00-{old}-{request}-01', 'clientId': 'private-client-id',
                      'messageId': 'private-row-id'},
            'recovery': {'traceparent': f'00-{retry}-{request}-01'},
            'initial': {'trace': old, 'id': root},
            'replay': {'trace': retry, 'id': root},
            'rendered': {'trace': receiver, 'id': root},
        }

        def span(trace, span_id, name, parent='', **fields):
            return dict(name=name, traceId=encoded(trace), spanId=encoded(span_id),
                        parentSpanId=encoded(parent), attributes=attrs(**fields))

        origin = {'user.id': 'sender-account', 'session.id': 'first-session',
                  'app.visit.id': 'first-visit', 'app.flow.id': 'one-flow', 'app.flow.record': 'terminal'}
        first = span(old, root, 'message.send', **origin, **{'app.flow.outcome': 'failed',
                     'app.flow.reason': 'network', 'app.flow.attempt': 1})
        self.retry = span(retry, root, 'message.send', **origin, **{'app.flow.outcome': 'success', 'app.flow.attempt': 2})
        self.receiver = span(receiver, root, 'realtime.process', **{'user.id': 'receiver-account',
                             'session.id': 'second-session', 'app.flow.record': 'terminal', 'app.flow.outcome': 'success'})
        self.receiver['links'] = [dict(traceId=encoded(old), spanId=encoded(server),
                                       attributes=attrs(**{'app.provenance': 'server_confirmed'}))]

        def checkpoint(trace, stage, span_id):
            return span(trace, span_id, 'checkpoint', root,
                        **{'app.flow.record': 'checkpoint', 'app.flow.stage': stage})

        def http(trace, name, code):
            return span(trace, server, name, request,
                        **{'user.id': 'sender-account', 'http.response.status_code': code})

        self.docs = {
            old: {'batches': [batch('web', first, checkpoint(old, 'request', '04' * 8)),
                              batch('api', http(old, POST, 201))]},
            retry: {'batches': [batch('web', self.retry, checkpoint(retry, 'ack', '04' * 8),
                                     checkpoint(retry, 'render', '05' * 8)), batch('api', http(retry, LOOKUP, 200))]},
            receiver: {'batches': [batch('web', self.receiver, checkpoint(receiver, 'refresh', '04' * 8),
                                        checkpoint(receiver, 'render', '05' * 8))]},
        }

    def verify(self):
        validate(self.receipt, self.docs.__getitem__, 'private-message-canary')

    def test_exact_causal_graph(self):
        self.verify()

    def test_requires_verified_receiver_link(self):
        self.receiver['links'][0]['attributes'] = attrs(**{'app.provenance': 'client_observed'})
        with self.assertRaisesRegex(ValueError, 'missing-sanitized-link'):
            self.verify()

    def test_requires_distinct_receiver_session(self):
        self.receiver['attributes'][1]['value']['stringValue'] = 'first-session'
        with self.assertRaisesRegex(ValueError, 'missing-receiver-render'):
            self.verify()

    def test_rejects_signed_reference_in_stored_trace(self):
        self.receiver['attributes'].extend(attrs(**{'test.private': 'private-causal-reference'}))
        with self.assertRaisesRegex(RuntimeError, 'private-content-in-trace'):
            self.verify()

    def use_direct_conversation(self):
        self.receipt['directID'] = '00aabbcc-ddee-4123-a567-001122334455'
        self.docs[self.receipt['initial']['trace']]['batches'][1]['scopeSpans'][0]['spans'][0]['name'] = DIRECT_POST
        self.docs[self.receipt['replay']['trace']]['batches'][1]['scopeSpans'][0]['spans'][0]['name'] = DIRECT_LOOKUP

    def test_requires_direct_transport_routes(self):
        self.use_direct_conversation()
        validate(self.receipt, self.docs.__getitem__, 'private-message-canary', direct=True)
        with self.assertRaisesRegex(ValueError, 'missing-http'):
            self.verify()

    def test_rejects_conversation_id_in_direct_trace(self):
        self.use_direct_conversation()
        self.receiver['attributes'].extend(attrs(**{'test.private': self.receipt['directID']}))
        with self.assertRaisesRegex(RuntimeError, 'private-content-in-trace'):
            validate(self.receipt, self.docs.__getitem__, 'private-message-canary', direct=True)

    def test_direct_row_checks_both_participants(self):
        self.use_direct_conversation()
        marker = 'private-message-canary'
        row = dict(actor=self.receipt['actor'], receiver=self.receipt['target'], conversation=self.receipt['directID'],
                   id=self.receipt['first']['messageId'], client=self.receipt['first']['clientId'],
                   digest=hashlib.sha256(marker.encode()).hexdigest())
        check_rows([row], self.receipt, marker)
        with self.assertRaisesRegex(RuntimeError, 'direct-message-receipt-mismatch'):
            check_rows([dict(row, receiver='another-participant')], self.receipt, marker)
