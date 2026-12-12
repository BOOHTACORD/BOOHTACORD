"""Negative controls use synthetic identifiers only."""
import base64
import unittest

from .kick_graph import ROUTE, verify_graph
from .kick_readback import linked_worker


def encoded(value):
    return base64.b64encode(bytes.fromhex(value)).decode()


def attrs(**pairs):
    return [{'key': k, 'value': {'intValue' if isinstance(v, int) else 'stringValue': str(v)}}
            for k, v in pairs.items()]


def batch(service, *spans):
    resource = {'attributes': attrs(**{'service.name': 'boohtacord-' + service})}
    return {'resource': resource, 'scopeSpans': [{'spans': list(spans)}]}


class KickGraph(unittest.TestCase):
    def setUp(self):
        tid, wid = 'ab' * 16, 'cd' * 16
        cid, pid, rid = '12' * 8, '34' * 8, '56' * 8
        self.receipt = dict(actor='admin', target='member', denied=403, revoked=1, disconnected=True,
                            traceparent=f'00-{tid}-{cid}-01')
        self.row = dict(actor='admin', target='member', attempts=1, completed=True, emitted=True,
                        cause=dict(version=1, trace_id=tid, span_id=rid))
        identity = {'user.id': 'admin', 'session.id': 'session'}
        success = {'app.flow.outcome': 'success', 'app.provenance': 'server_confirmed'}
        client = dict(name='api.request', traceId=encoded(tid), spanId=encoded(cid))
        self.post = dict(name=ROUTE, traceId=encoded(tid), spanId=encoded(pid), parentSpanId=encoded(cid),
                         attributes=attrs(**identity, **{'http.route': ROUTE, 'http.response.status_code': 200}),
                         events=[dict(name='app.admin.voice.kicked')])
        self.command = dict(name='voice.revoke.server', traceId=encoded(tid), spanId=encoded(rid),
                            parentSpanId=encoded(pid), attributes=attrs(**identity, **success),
                            events=[dict(name='app.server.stage', attributes=attrs(**success, **{'app.flow.stage': x}))
                                    for x in ('commit', 'enqueue')])
        self.trace = dict(batches=[batch('web', client), batch('api', self.post, self.command)])
        self.attempt = dict(name='voice.sfu_revocation.attempt', traceId=encoded(wid), spanId=encoded('78' * 8),
                            attributes=attrs(**success, **{'app.worker.result': 'sfu_api_ack', 'app.worker.attempt': 1}),
                            links=[dict(traceId=encoded(tid), spanId=encoded(rid))])
        self.worker = dict(batches=[batch('api', self.attempt)])

    def verify(self):
        return verify_graph(self.receipt, self.row, self.trace, self.worker)

    def test_graph(self):
        self.assertTrue(self.verify())

    def test_worker_selection(self):
        cause = self.row['cause']
        other = dict(self.attempt, links=[dict(traceId=encoded('ab' * 16), spanId=encoded('78' * 8))])
        foreign = dict(batches=[batch('api', other)])
        self.assertIs(linked_worker([foreign, self.worker], cause), self.worker)
        with self.assertRaisesRegex(ValueError, 'worker-link-not-visible'):
            linked_worker([foreign], cause)
        with self.assertRaisesRegex(RuntimeError, 'duplicate attempts'):
            linked_worker([self.worker, self.worker], cause)

    def test_mutations(self):
        cases = [
            ('foreign-trace', lambda: self.post.update(traceId=encoded('ef' * 16))),
            ('post-route', lambda: self.post.update(name='other')),
            ('post-span', lambda: self.post.update(parentSpanId=encoded('11' * 8))),
            ('revoke-stage', lambda: self.command['events'].pop()),
            ('revoke-stage', lambda: self.command['events'].reverse()),
            ('revoke-session', lambda: self.command['attributes'][1]['value'].update(stringValue='other')),
            ('row-identity', lambda: self.row.update(target='other')),
            ('row-state', lambda: self.row.update(emitted=False)),
            ('row-cause-mismatch', lambda: self.row['cause'].update(span_id='34' * 8)),
            ('worker-link', lambda: self.attempt['links'][0].update(spanId=encoded('57' * 8))),
            ('worker-span', lambda: self.worker['batches'].append(batch('api', self.attempt))),
            ('worker-trace', lambda: self.attempt.update(parentSpanId=encoded('12' * 8))),
            ('client-span', lambda: self.trace['batches'].pop(0)),
        ]
        for error, mutate in cases:
            with self.subTest(error=error):
                self.setUp()
                mutate()
                with self.assertRaisesRegex(ValueError, error):
                    self.verify()
