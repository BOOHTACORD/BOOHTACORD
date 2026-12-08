"""Microphone input switch outcome query against isolated Collector and Tempo."""
import os
import unittest
import uuid

from .check_trace_queries import render_query
from .runtime_fixture import RuntimeDashboardFixture


@unittest.skipUnless(os.environ.get('TRACE_DASHBOARD_RUNTIME') == '1', 'isolated Tempo runtime opt-in required')
class AudioInputDashboardRuntimeTest(RuntimeDashboardFixture):
    def test_bounded_input_switch_outcomes_are_visible_and_unrelated_audio_is_excluded(self):
        success, fallback, error = uuid.uuid4().hex, uuid.uuid4().hex, uuid.uuid4().hex
        other, spoofed = uuid.uuid4().hex, uuid.uuid4().hex
        self.send([self.span(success, uuid.uuid4().hex[:16], {'name': 'audio.input.switch',
                   'platform': 'web', 'phase': 'prejoin', 'result': 'success'})])
        self.send([self.span(fallback, uuid.uuid4().hex[:16], {'name': 'audio.input.switch',
                   'platform': 'android', 'phase': 'active', 'result': 'fallback'})],
                  service='boohtacord-android', platform='android')
        self.send([self.span(error, uuid.uuid4().hex[:16], {'name': 'audio.input.switch',
                   'platform': 'windows', 'phase': 'reconnect', 'result': 'error'})],
                  service='boohtacord-windows', platform='windows')
        self.send([self.span(other, uuid.uuid4().hex[:16], {'name': 'voice.audio.sample',
                   'noise.engine': 'rnnoise', 'noise.status': 'active'})])
        self.send([self.span(spoofed, uuid.uuid4().hex[:16], {'name': 'audio.input.switch',
                   'platform': 'web', 'phase': 'prejoin', 'result': 'success'})],
                  service='spoof-service', platform=None)

        def check():
            found = self.search(70, self.values())
            self.assertIn(success, found)
            self.assertIn(fallback, found)
            self.assertIn(error, found)
            self.assertNotIn(other, found)
            self.assertNotIn(spoofed, found)

        self.eventually(check)

    def test_incomplete_input_switch_observations_stay_searchable_but_leave_the_panel_unknown(self):
        # The relay stores platform alone, or platform with only one of the two
        # closed strings, when no valid phase or no valid result was observed.
        # Both incomplete shapes must stay visible to an ordinary name search,
        # yet the bounded panel query must never return them: the table then
        # stays unknown instead of showing a platform with a missing phase or
        # result. Asserting ordinary searchability inside the same attempt keeps
        # the exclusion meaningful only once the span is actually indexed.
        phase_only, result_only = uuid.uuid4().hex, uuid.uuid4().hex
        self.send([self.span(phase_only, uuid.uuid4().hex[:16],
                   {'name': 'audio.input.switch', 'platform': 'web', 'phase': 'prejoin'})])
        self.send([self.span(result_only, uuid.uuid4().hex[:16],
                   {'name': 'audio.input.switch', 'platform': 'web', 'result': 'success'})])
        panel_query = render_query(self.panels[70]['targets'][0]['query'], self.values())

        def found(query):
            return {row['traceID'].lower().zfill(32) for row in self.search_query(query)}

        def check():
            for incomplete in (phase_only, result_only):
                self.assertIn(incomplete, found('{ name = "audio.input.switch" }'))
                self.assertNotIn(incomplete, found(panel_query))

        self.eventually(check)
