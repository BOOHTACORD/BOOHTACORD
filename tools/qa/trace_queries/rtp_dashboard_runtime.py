"""Ordinary RTP voice.audio.sample query against isolated Collector and Tempo."""
import os
import time
import unittest
import uuid

from .check_trace_queries import render_query
from .runtime_fixture import RuntimeDashboardFixture

BOUNDED_RTP_FIELDS = {'client.platform', 'voice.audio.profile', 'direction', 'codec', 'channels',
                      'sample_rate', 'dtx', 'red', 'fec', 'stereo', 'bitrate_kbps', 'packets',
                      'jitter_ms', 'loss_percent', 'concealed_samples', 'concealment_events'}
# Selected only so the dashboard transformation can classify a row; never visible.
NOISE_HELPER = 'noise.engine'


def projected(traces):
    """Trace ID -> (selected span attributes, attribute value kinds)."""
    found = {}
    for trace in traces:
        span_sets = trace.get('spanSets') or ([trace['spanSet']] if trace.get('spanSet') else [])
        attributes, kinds = {}, set()
        for span_set in span_sets:
            for span in span_set.get('spans', []):
                for attribute in span.get('attributes', []):
                    attributes[attribute['key']] = next(iter(attribute['value'].values()))
                    kinds.add(tuple(attribute['value']))
        found[trace['traceID'].lower().zfill(32)] = (attributes, kinds)
    return found


@unittest.skipUnless(os.environ.get('TRACE_DASHBOARD_RUNTIME') == '1', 'isolated Tempo runtime opt-in required')
class RtpDashboardRuntimeTest(RuntimeDashboardFixture):
    def panel_rows(self, panel_id):
        query = render_query(self.panels[panel_id]['targets'][0]['query'], self.values())
        return projected(self.search_query(query))

    def visible_rows(self, panel_id):
        """Raw panel rows plus the dashboard's own exclusion, as Grafana renders it."""
        rows = self.panel_rows(panel_id)
        options = next(t['options'] for t in self.panels[panel_id]['transformations']
                       if t['id'] == 'filterByValue')
        dropped = {trace_id for trace_id, (attributes, _) in rows.items()
                   if any(entry['config']['id'] == 'isNotNull' and entry['fieldName'] in attributes
                          for entry in options['filters'])}
        return rows, {trace_id: found for trace_id, found in rows.items() if trace_id not in dropped}

    def test_bounded_rtp_directions_are_visible_and_rnnoise_and_foreign_signals_are_excluded(self):
        sender, receiver = uuid.uuid4().hex, uuid.uuid4().hex
        twin_a, twin_b = uuid.uuid4().hex, uuid.uuid4().hex
        pure_noise, mixed_noise = uuid.uuid4().hex, uuid.uuid4().hex
        other_name, spoofed, resource_only = uuid.uuid4().hex, uuid.uuid4().hex, uuid.uuid4().hex
        twin = {'name': 'voice.audio.sample', 'client.platform': 'web',
                'voice.audio.profile': 'speech-96-v1', 'direction': 'sender',
                'codec': 'opus', 'bitrate_kbps': '96'}
        # A same-named resource attribute must not replace the stored span value
        # in the rendered row, and a span carrying only that resource attribute
        # is not an ordinary RTP observation.
        self.send([self.span(sender, uuid.uuid4().hex[:16],
                   {'name': 'voice.audio.sample', 'client.platform': 'web',
                    'voice.audio.profile': 'speech-96-v1', 'direction': 'sender',
                    'codec': 'opus', 'bitrate_kbps': '96'})], resource_extra={'direction': 'receiver'})
        self.send([self.span(receiver, uuid.uuid4().hex[:16],
                   {'name': 'voice.audio.sample', 'client.platform': 'windows',
                    'voice.audio.profile': 'baseline-128-v1', 'direction': 'receiver',
                    'codec': 'opus', 'jitter_ms': '10'})],
                  service='boohtacord-windows', platform='windows')
        self.send([self.span(twin_a, uuid.uuid4().hex[:16], dict(twin)),
                   self.span(twin_b, uuid.uuid4().hex[:16], dict(twin))])
        self.send([self.span(pure_noise, uuid.uuid4().hex[:16], {'name': 'voice.audio.sample',
                   'client.platform': 'web', 'noise.engine': 'rnnoise', 'noise.status': 'active',
                   'noise.reason': 'overload'})])
        self.send([self.span(mixed_noise, uuid.uuid4().hex[:16], {'name': 'voice.audio.sample',
                   'client.platform': 'web', 'voice.audio.profile': 'speech-64-v1',
                   'direction': 'sender', 'noise.engine': 'rnnoise', 'noise.status': 'active'})])
        self.send([self.span(resource_only, uuid.uuid4().hex[:16],
                   {'name': 'voice.audio.sample', 'client.platform': 'web',
                    'voice.audio.profile': 'speech-96-v1'})], resource_extra={'direction': 'sender'})
        self.send([self.span(other_name, uuid.uuid4().hex[:16], {'name': 'voice.disconnect',
                   'client.platform': 'web', 'voice.disconnect.reason': 'kick',
                   'voice.disconnect.source': 'server', 'voice.reconnect_allowed': True})])
        self.send([self.span(spoofed, uuid.uuid4().hex[:16], dict(twin))],
                  service='spoof-service', platform=None)

        def check():
            rows, visible = self.visible_rows(73)
            # Both full ordinary sides and two identical valid senders survive.
            for expected in (sender, receiver, twin_a, twin_b):
                self.assertIn(expected, visible)
            for excluded in (pure_noise, mixed_noise, other_name, spoofed, resource_only):
                self.assertNotIn(excluded, visible)
            # The query is a justified superset of ordinary directions plus the
            # noise helper. Only the dashboard exclusion keeps a mixed RNNoise
            # row out of the visible table; the query alone must not be asked
            # for an absent attribute, which Tempo 2.10.3 selects unreliably.
            self.assertIn(mixed_noise, rows)
            self.assertEqual(rows[mixed_noise][0][NOISE_HELPER], 'rnnoise')
            self.assertEqual(rows[sender][0]['direction'], 'sender')
            self.assertNotIn(NOISE_HELPER, rows[sender][0])

        self.eventually(check)

    def test_incomplete_sample_without_direction_is_ordinary_searchable_but_excluded_by_the_panel_query(self):
        # The relay may store a sample with the authenticated platform and a
        # known profile but no direction. Such an incomplete observation must
        # remain visible to an ordinary name search, yet the bounded panel
        # query must never return it: the table then stays unknown instead of
        # showing a platform with a missing direction.
        incomplete = uuid.uuid4().hex
        self.send([self.span(incomplete, uuid.uuid4().hex[:16],
                   {'name': 'voice.audio.sample', 'client.platform': 'web',
                    'voice.audio.profile': 'speech-96-v1'})])

        def check():
            ordinary = {t['traceID'].lower().zfill(32)
                        for t in self.search_query('{ name = "voice.audio.sample" }')}
            self.assertIn(incomplete, ordinary)
            self.assertNotIn(incomplete, self.panel_rows(73))

        self.eventually(check)

    def test_stored_rtp_samples_project_only_the_bounded_relay_fields(self):
        expected = {}
        for service, platform, attributes in (
                ('boohtacord-web', 'web', {'client.platform': 'web', 'voice.audio.profile': 'speech-96-v1',
                                           'direction': 'sender', 'codec': 'opus', 'bitrate_kbps': '96'}),
                ('boohtacord-windows', 'windows', {'client.platform': 'windows',
                                                    'voice.audio.profile': 'baseline-128-v1',
                                                    'direction': 'receiver', 'codec': 'opus',
                                                    'jitter_ms': '10'})):
            trace_id = uuid.uuid4().hex
            expected[trace_id] = attributes
            self.send([self.span(trace_id, uuid.uuid4().hex[:16],
                       {'name': 'voice.audio.sample', **attributes})], service=service, platform=platform)
        # A stored span that leaked private fields must still not expose them:
        # the panel query projects only the bounded relay attributes, and the
        # relay contract stores every value, including numeric buckets, as a
        # string.
        leaked = uuid.uuid4().hex
        leaked_attributes = {'client.platform': 'web', 'voice.audio.profile': 'speech-96-v1',
                             'direction': 'sender', 'participant_id': 'private',
                             'audio.level_db': '-9', 'device.label': 'secret'}
        self.send([self.span(leaked, uuid.uuid4().hex[:16],
                   {'name': 'voice.audio.sample', **leaked_attributes})])
        query = render_query(self.panels[73]['targets'][0]['query'], self.values())

        def projection():
            found = projected(self.search_query(query))
            for trace_id, (attributes, kinds) in found.items():
                # service.name is the datasource trace column, never relay payload.
                self.assertTrue(set(attributes) - {'service.name'} <= BOUNDED_RTP_FIELDS | {NOISE_HELPER},
                                trace_id)
                self.assertTrue(kinds <= {('stringValue',)}, trace_id)
            scoped = {trace_id: {key: value for key, value in attributes.items() if key in BOUNDED_RTP_FIELDS}
                      for trace_id, (attributes, _) in found.items()
                      if trace_id in expected or trace_id == leaked}
            self.assertEqual(scoped, {**expected,
                                      leaked: {key: value for key, value in leaked_attributes.items()
                                               if key in BOUNDED_RTP_FIELDS}})
            for trace_id in [*expected, leaked]:
                self.assertNotIn(NOISE_HELPER, found[trace_id][0])

        self.eventually(projection)

    def test_rtp_panel_is_unknown_when_no_matching_events_exist(self):
        # A time range with no matching events must return zero rows without
        # an error; the dashboard renders that empty panel as unknown
        # (noValue), never a measured zero. The window predates ingestion on
        # the fresh isolated QA stack this opt-in test targets.
        now = int(time.time())
        query = render_query(self.panels[73]['targets'][0]['query'], self.values())
        found = {r['traceID'].lower().zfill(32)
                 for r in self.search_query(query, start=now-7200, end=now-3600)}
        self.assertEqual(found, set())