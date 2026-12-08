"""Voice disconnect outcome query against isolated Collector and Tempo."""
import json
import os
import time
import unittest
import urllib.parse
import uuid

from .check_trace_queries import render_query
from .runtime_fixture import RuntimeDashboardFixture


@unittest.skipUnless(os.environ.get('TRACE_DASHBOARD_RUNTIME') == '1', 'isolated Tempo runtime opt-in required')
class VoiceDisconnectDashboardRuntimeTest(RuntimeDashboardFixture):
    def test_bounded_disconnect_outcomes_are_visible_and_foreign_signals_are_excluded(self):
        kick, banned, voluntary, lost = (uuid.uuid4().hex for _ in range(4))
        other, spoofed = uuid.uuid4().hex, uuid.uuid4().hex
        self.send([self.span(kick, uuid.uuid4().hex[:16], {'name': 'voice.disconnect',
                   'client.platform': 'web', 'voice.disconnect.reason': 'kick',
                   'voice.disconnect.source': 'server', 'voice.reconnect_allowed': True})])
        self.send([self.span(banned, uuid.uuid4().hex[:16], {'name': 'voice.disconnect',
                   'client.platform': 'web', 'voice.disconnect.reason': 'banned',
                   'voice.disconnect.source': 'server', 'voice.reconnect_allowed': False})])
        self.send([self.span(voluntary, uuid.uuid4().hex[:16], {'name': 'voice.disconnect',
                   'client.platform': 'android', 'voice.disconnect.reason': 'voluntary_leave',
                   'voice.disconnect.source': 'local', 'voice.reconnect_allowed': True})],
                  service='boohtacord-android', platform='android')
        self.send([self.span(lost, uuid.uuid4().hex[:16], {'name': 'voice.disconnect',
                   'client.platform': 'windows', 'voice.disconnect.reason': 'transport',
                   'voice.disconnect.source': 'transport', 'voice.reconnect_allowed': True})],
                  service='boohtacord-windows', platform='windows')
        self.send([self.span(other, uuid.uuid4().hex[:16], {'name': 'audio.input.switch',
                   'platform': 'web', 'phase': 'prejoin', 'result': 'success'})])
        self.send([self.span(spoofed, uuid.uuid4().hex[:16], {'name': 'voice.disconnect',
                   'client.platform': 'web', 'voice.disconnect.reason': 'kick',
                   'voice.disconnect.source': 'server', 'voice.reconnect_allowed': True})],
                  service='spoof-service', platform=None)

        def check():
            found = self.search(71, self.values())
            for expected in (kick, banned, voluntary, lost):
                self.assertIn(expected, found)
            self.assertNotIn(other, found)
            self.assertNotIn(spoofed, found)

        self.eventually(check)

    def test_disconnect_panel_is_unknown_when_no_matching_events_exist(self):
        # A time range with no matching events must return zero rows without
        # an error; the dashboard renders that empty panel as unknown
        # (noValue), never a measured zero. The window predates ingestion on
        # the fresh isolated QA stack this opt-in test targets.
        query = render_query(self.panels[71]['targets'][0]['query'], self.values())
        params = urllib.parse.urlencode({'q': query, 'start': int(time.time()) - 7200,
                                         'end': int(time.time()) - 3600, 'limit': 500, 'spss': 50})
        with self.opener.open(self.tempo + '/api/search?' + params, timeout=10) as response:
            self.assertEqual(response.status, 200)
            found = {r['traceID'].lower().zfill(32) for r in json.load(response).get('traces', [])}
        self.assertEqual(found, set())
