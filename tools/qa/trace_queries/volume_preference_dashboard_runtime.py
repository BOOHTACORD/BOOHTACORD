"""Volume preference outcome query against isolated Collector and Tempo."""
import json
import os
import time
import unittest
import urllib.parse
import uuid

from .check_trace_queries import render_query
from .runtime_fixture import RuntimeDashboardFixture


@unittest.skipUnless(os.environ.get('TRACE_DASHBOARD_RUNTIME') == '1', 'isolated Tempo runtime opt-in required')
class VolumePreferenceDashboardRuntimeTest(RuntimeDashboardFixture):
    def test_bounded_volume_outcomes_are_visible_and_foreign_signals_are_excluded(self):
        success, fallback, error = uuid.uuid4().hex, uuid.uuid4().hex, uuid.uuid4().hex
        other, spoofed = uuid.uuid4().hex, uuid.uuid4().hex
        self.send([self.span(success, uuid.uuid4().hex[:16], {'name': 'voice.volume.preference',
                   'client.platform': 'web', 'volume_preference_apply': 'success'})])
        self.send([self.span(fallback, uuid.uuid4().hex[:16], {'name': 'voice.volume.preference',
                   'client.platform': 'android', 'volume_preference_apply': 'fallback'})],
                  service='boohtacord-android', platform='android')
        self.send([self.span(error, uuid.uuid4().hex[:16], {'name': 'voice.volume.preference',
                   'client.platform': 'windows', 'volume_preference_apply': 'error'})],
                  service='boohtacord-windows', platform='windows')
        self.send([self.span(other, uuid.uuid4().hex[:16], {'name': 'voice.disconnect',
                   'client.platform': 'web', 'voice.disconnect.reason': 'kick',
                   'voice.disconnect.source': 'server', 'voice.reconnect_allowed': True})])
        self.send([self.span(spoofed, uuid.uuid4().hex[:16], {'name': 'voice.volume.preference',
                   'client.platform': 'web', 'volume_preference_apply': 'success'})],
                  service='spoof-service', platform=None)

        def check():
            found = self.search(72, self.values())
            for expected in (success, fallback, error):
                self.assertIn(expected, found)
            self.assertNotIn(other, found)
            self.assertNotIn(spoofed, found)

        self.eventually(check)

    def test_platform_only_span_is_ordinary_searchable_but_excluded_by_the_panel_query(self):
        # The relay may store client.platform alone when no valid outcome was
        # observed. Such an incomplete observation must remain visible to an
        # ordinary name search, yet the bounded panel query must never return
        # it: the table then stays unknown instead of showing a platform with
        # a missing result.
        platform_only = uuid.uuid4().hex
        self.send([self.span(platform_only, uuid.uuid4().hex[:16],
                   {'name': 'voice.volume.preference', 'client.platform': 'web'})])
        panel_query = render_query(self.panels[72]['targets'][0]['query'], self.values())

        def search(query):
            params = urllib.parse.urlencode({'q': query, 'start': int(time.time()) - 900,
                                             'end': int(time.time()) + 1, 'limit': 500, 'spss': 50})
            with self.opener.open(self.tempo + '/api/search?' + params, timeout=10) as response:
                self.assertEqual(response.status, 200)
                return {r['traceID'].lower().zfill(32) for r in json.load(response).get('traces', [])}

        def check():
            self.assertIn(platform_only, search('{ name = "voice.volume.preference" }'))
            self.assertNotIn(platform_only, search(panel_query))

        self.eventually(check)

    def test_stored_volume_outcomes_project_only_the_bounded_relay_fields(self):
        expected = {}
        for platform, outcome in (('web', 'success'), ('android', 'fallback'), ('windows', 'error')):
            trace_id = uuid.uuid4().hex
            expected[trace_id] = (platform, outcome)
            self.send([self.span(trace_id, uuid.uuid4().hex[:16],
                       {'name': 'voice.volume.preference', 'client.platform': platform,
                        'volume_preference_apply': outcome})],
                      service='boohtacord-' + platform, platform=platform)
        # A stored span that leaked private fields must still not expose them:
        # the panel query projects only the bounded relay attributes.
        leaked = uuid.uuid4().hex
        self.send([self.span(leaked, uuid.uuid4().hex[:16],
                   {'name': 'voice.volume.preference', 'client.platform': 'web',
                    'volume_preference_apply': 'success', 'participant_id': 'private',
                    'volume': '175', 'room.name': 'secret', 'device.label': 'secret'})])
        query = render_query(self.panels[72]['targets'][0]['query'], self.values())
        params = urllib.parse.urlencode({'q': query, 'start': int(time.time()) - 900,
                                         'end': int(time.time()) + 1, 'limit': 50, 'spss': 10})

        def projection():
            with self.opener.open(self.tempo + '/api/search?' + params, timeout=10) as response:
                traces = json.load(response).get('traces', [])
            found = {}
            for trace in traces:
                span_sets = trace.get('spanSets') or ([trace['spanSet']] if trace.get('spanSet') else [])
                for span_set in span_sets:
                    for span in span_set.get('spans', []):
                        attributes = {a['key']: next(iter(a['value'].values()))
                                      for a in span.get('attributes', [])}
                        found[trace['traceID'].lower().zfill(32)] = attributes
            bounded = {'client.platform', 'volume_preference_apply'}
            for trace_id, attributes in found.items():
                self.assertTrue(set(attributes) - {'service.name'} <= bounded, trace_id)
            self.assertEqual({trace_id: (attributes['client.platform'], attributes['volume_preference_apply'])
                              for trace_id, attributes in found.items()
                              if trace_id in expected or trace_id == leaked},
                             {**expected, leaked: ('web', 'success')})

        self.eventually(projection)

    def test_volume_panel_is_unknown_when_no_matching_events_exist(self):
        # A time range with no matching events must return zero rows without
        # an error; the dashboard renders that empty panel as unknown
        # (noValue), never a measured zero. The window predates ingestion on
        # the fresh isolated QA stack this opt-in test targets.
        query = render_query(self.panels[72]['targets'][0]['query'], self.values())
        params = urllib.parse.urlencode({'q': query, 'start': int(time.time()) - 7200,
                                         'end': int(time.time()) - 3600, 'limit': 500, 'spss': 50})
        with self.opener.open(self.tempo + '/api/search?' + params, timeout=10) as response:
            self.assertEqual(response.status, 200)
            found = {r['traceID'].lower().zfill(32) for r in json.load(response).get('traces', [])}
        self.assertEqual(found, set())