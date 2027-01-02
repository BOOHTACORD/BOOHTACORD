"""Synthetic negative controls for mixed sessions, wrong media and incomplete joins."""
import unittest

from .screen_checks import JOIN, RECONNECT, ROUTES, START, STAGES, STOP, VIEW
from .screen_graph import validate
from ..test_kick_graph import attrs, batch, encoded


class ScreenGraph(unittest.TestCase):
    def setUp(self):
        self.docs = {}
        self.receipt = dict(users=['sender-account', 'viewer-account'], joins=[[], []], terminals=[{}, {}])
        for i, names in enumerate(((JOIN, START, STOP), (JOIN, VIEW))):
            for name in names:
                self.make_trace(i, name)

    def make_trace(self, i, name):
        tid = f'{len(self.docs)+1:02x}' * 16
        fields = {'user.id': self.receipt['users'][i], 'session.id': f'session-{i}', 'app.visit.id': f'visit-{i}',
                  'app.media.session.id': f'media-{i}' if name == JOIN else f'{i+10:02x}' * 16, 'app.flow.id': tid, 'app.flow.name': name, 'app.flow.attempt': 1}
        web, api = [], []

        def add(group, operation, parent, **extra):
            sid = f'{len(web)+len(api)+1:02x}' * 8
            values = dict(fields, **extra)
            values['app.provenance'] = 'client_observed' if group is web else 'server_confirmed'
            group.append(dict(name=operation, traceId=encoded(tid), spanId=encoded(sid),
                              parentSpanId=encoded(parent), attributes=attrs(**values)))
            return sid

        stage, steps = STAGES[name]
        root = add(web, name, '', **{'app.flow.stage': stage, 'app.flow.record': 'terminal', 'app.flow.outcome': 'success'})
        self.receipt['terminals'][i][name] = dict(trace=tid, id=root)
        add(web, name, root, **{'app.flow.record': 'start', 'app.flow.stage': 'intent'})
        for step in sorted(steps):
            add(web, name, root, **{'app.flow.record': 'checkpoint', 'app.flow.stage': step})
        if name == JOIN:
            for route, stage, status in ROUTES:
                request = add(web, 'api.request', root, **{'http.response.status_code': status})
                post = add(api, route, request, **{'http.response.status_code': status})
                add(api, f'voice.{stage}.server', post, **{'app.flow.stage': stage, 'app.flow.outcome': 'success'})
                self.receipt['joins'][i].append(dict(traceparent=f'00-{tid}-{request}-01', flow=tid,
                                                    visit=fields['app.visit.id'], attempt='1', status=status,
                                                    media=fields['app.media.session.id'], lease=f'{i+10:02x}' * 16))
        self.docs[tid] = dict(batches=[batch('web', *web), batch('api', *api)])

    def verify(self):
        validate(self.receipt, self.docs.__getitem__)

    def test_graph(self):
        self.verify()

    def test_reconnect_requires_a_distinct_recovered_view(self):
        self.receipt['recovered'] = dict(frames=5)
        self.make_trace(1, RECONNECT)
        with self.assertRaisesRegex(ValueError, 'missing-recovered-view'):
            self.verify()

    def test_join_cannot_replace_reconnect(self):
        self.receipt['recovered'] = dict(frames=5)
        viewer = self.receipt['terminals'][1]
        viewer[RECONNECT] = viewer[JOIN]
        with self.assertRaisesRegex(ValueError, 'reused-trace'):
            self.verify()

    def test_reconnect_needs_ready_checkpoint(self):
        self.receipt['recovered'] = dict(frames=5)
        self.make_trace(1, RECONNECT)
        self.docs['06' * 16]['batches'][0]['scopeSpans'][0]['spans'].pop()
        with self.assertRaisesRegex(ValueError, 'missing-stage'):
            self.verify()

    def test_missing_credential(self):
        self.docs['01' * 16]['batches'][1]['scopeSpans'][0]['spans'].pop()
        with self.assertRaisesRegex(ValueError, 'join-edge'):
            self.verify()

    def test_preview_cannot_replace_receiver(self):
        self.receipt['terminals'][1][VIEW] = self.receipt['terminals'][0][START]
        with self.assertRaisesRegex(ValueError, 'reused-trace'):
            self.verify()

    def test_wrong_media(self):
        for span in self.docs['05' * 16]['batches'][0]['scopeSpans'][0]['spans']:
            span['attributes'][3]['value']['stringValue'] = 'foreign-media'
        with self.assertRaisesRegex(ValueError, 'foreign-media-session'):
            self.verify()

    def test_missing_decode(self):
        spans = self.docs['05' * 16]['batches'][0]['scopeSpans'][0]['spans']
        spans.pop(2)
        with self.assertRaisesRegex(ValueError, 'missing-stage'):
            self.verify()

    def test_other_account(self):
        self.docs['02' * 16]['leak'] = self.receipt['users'][1]
        with self.assertRaisesRegex(RuntimeError, 'foreign account'):
            self.verify()

    def test_unrelated_export(self):
        self.receipt['terminals'][0][STOP]['id'] = 'ff' * 8
        with self.assertRaisesRegex(ValueError, 'wrong-exported-terminal'):
            self.verify()
