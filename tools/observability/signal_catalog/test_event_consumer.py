"""Finite anchored event predicates must not claim prefix or negative coverage."""
import unittest

from .event_consumer import event_consumer


class EventConsumerTest(unittest.TestCase):
    def test_only_bounded_event_matches_are_declared(self):
        doc = {'uid': 'boohtacord-traces'}
        path = 'docker/observability/dashboards/traces.json'
        prefix = '{ event:name =~ `^app[.]message[.](sent|edited)([.](rejected|failed))?$` }'
        panel = {'id': 85, 'targets': [{'query': prefix}]}
        want = {'path': path, 'dashboard_uid': doc['uid'], 'panel': 85}
        for name in ('app.message.sent', 'app.message.edited'):
            self.assertEqual(event_consumer(name, 'span/event', doc, panel, path), want)
        for name in ('app.message.sent.extra', 'app.message.deleted', 'app.dm.message.sent'):
            self.assertIsNone(event_consumer(name, 'span/event', doc, panel, path))
        self.assertIsNone(event_consumer('app.message.sent', 'Counter', doc, panel, path))
        for query in ('{ event:name !~ `^app[.]message[.]sent$` }',
                      '{ event:name =~ `^app[.]message[.].*$` }',
                      '{ event:name =~ `app[.]message[.]sent` }',
                      '{ event:name =~ `^app[.]message[.](sent$` }'):
            panel['targets'][0]['query'] = query
            self.assertIsNone(event_consumer('app.message.sent', 'span/event', doc, panel, path))
