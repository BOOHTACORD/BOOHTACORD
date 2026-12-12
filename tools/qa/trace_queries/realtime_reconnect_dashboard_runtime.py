"""Realtime reconnect operator panels against isolated Collector and Tempo."""
import json
import os
import time
import unittest
import urllib.parse
import uuid

from .check_trace_queries import render_query
from .runtime_fixture import RuntimeDashboardFixture

RECOVERED = {'name': 'realtime.reconnect', 'app.flow.record': 'terminal', 'app.flow.outcome': 'success',
             'app.flow.reason': 'none', 'app.realtime.trigger': 'socket_error',
             'app.realtime.recovery.duration_ms': 3000}
FAILED = dict(RECOVERED, **{'app.flow.outcome': 'failed', 'app.flow.reason': 'socket_error',
                            'app.realtime.recovery.duration_ms': None})
# Observed on Tempo 2.10.3: select() also returns the attributes the query
# filtered on, so the rendered columns are a superset of the select list. No
# identity, session, flow or message attribute ever appears.
BOUNDED = {'service.name', 'app.flow.outcome', 'app.realtime.trigger', 'app.flow.reason', 'app.flow.stage',
           'app.flow.attempt', 'app.realtime.recovery.duration_ms', 'app.client.version', 'client.platform',
           'app.schema.version', 'app.flow.record'}


@unittest.skipUnless(os.environ.get('TRACE_DASHBOARD_RUNTIME') == '1', 'isolated Tempo runtime opt-in required')
class RealtimeReconnectDashboardRuntimeTest(RuntimeDashboardFixture):
    def terminal(self, **extra):
        attributes = {'app.flow.name': 'realtime.reconnect', 'app.flow.stage': 'ready',
                      'app.flow.attempt': 2, 'app.client.version': '1.0.56+82'}
        attributes.update({key: value for key, value in extra.items() if value is not None})
        return self.attrs(**attributes)

    def send_terminal(self, **extra):
        trace_id = uuid.uuid4().hex
        self.send([self.span(trace_id, uuid.uuid4().hex[:16], self.terminal(**extra))])
        return trace_id

    def projection(self, panel_id):
        """Trace ID -> projected span attributes, as the table renders a row."""
        query = render_query(self.panels[panel_id]['targets'][0]['query'], self.values())
        params = urllib.parse.urlencode({'q': query, 'start': int(time.time()) - 900,
                                         'end': int(time.time()) + 1, 'limit': 500, 'spss': 50})
        with self.opener.open(self.tempo + '/api/search?' + params, timeout=10) as response:
            self.assertEqual(response.status, 200)
            traces = json.load(response).get('traces', [])
        found = {}
        for trace in traces:
            span_sets = trace.get('spanSets') or ([trace['spanSet']] if trace.get('spanSet') else [])
            for span_set in span_sets:
                for span in span_set.get('spans', []):
                    found[trace['traceID'].lower().zfill(32)] = {a['key']: next(iter(a['value'].values()))
                                                                 for a in span.get('attributes', [])}
        return found

    def test_completed_recoveries_and_failed_attempts_are_separate_series(self):
        recovered = self.send_terminal(**RECOVERED)
        failed = self.send_terminal(**FAILED)

        def check():
            done, problems = self.search(74, self.values()), self.search(75, self.values())
            self.assertIn(recovered, done)
            self.assertNotIn(recovered, problems)
            self.assertIn(failed, problems)
            self.assertNotIn(failed, done)

        self.eventually(check)

    def test_expected_rejections_first_connects_and_non_terminals_are_absent(self):
        # Panel 50 owns expected rejections and cancellations per user; a first
        # realtime.connect is not a recovery; a non-terminal record is not a
        # completed attempt. None of them may become an operator row here.
        rejected = {outcome: self.send_terminal(**dict(RECOVERED, **{'app.flow.outcome': outcome}))
                    for outcome in ('cancelled', 'rejected', 'superseded')}
        first = self.send_terminal(**dict(RECOVERED, **{'app.flow.name': 'realtime.connect'}))
        records = [self.send_terminal(**dict(RECOVERED, **{'app.flow.record': record}))
                   for record in ('start', 'checkpoint')]

        def check():
            done, problems = self.search(74, self.values()), self.search(75, self.values())
            for excluded in set(rejected.values()) | {first, *records}:
                self.assertNotIn(excluded, done)
                self.assertNotIn(excluded, problems)

        self.eventually(check)

    def test_recovered_and_failed_rows_project_only_bounded_fields_and_measured_ttr(self):
        recovered = self.send_terminal(**RECOVERED)
        failed = self.send_terminal(**FAILED)
        leaked = self.send_terminal(**dict(RECOVERED, participant_id='private', room_name='secret'))

        def check():
            done, problems = self.projection(74), self.projection(75)
            self.assertIn(recovered, done)
            self.assertIn(failed, problems)
            self.assertIn(leaked, done)
            row = done[recovered]
            self.assertEqual(row['client.platform'], 'web')
            self.assertEqual(row['app.realtime.recovery.duration_ms'], '3000')
            self.assertEqual(row['app.realtime.trigger'], 'socket_error')
            self.assertEqual(row['app.client.version'], '1.0.56+82')
            self.assertNotIn('app.realtime.recovery.duration_ms', problems[failed])
            for attributes in (row, problems[failed], done[leaked]):
                self.assertTrue(set(attributes) <= BOUNDED, attributes)

        self.eventually(check)