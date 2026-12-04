"""RNNoise dashboard query against isolated Collector and Tempo."""
import os
import unittest
import uuid

from .runtime_fixture import RuntimeDashboardFixture


@unittest.skipUnless(os.environ.get('TRACE_DASHBOARD_RUNTIME') == '1', 'isolated Tempo runtime opt-in required')
class NoiseDashboardRuntimeTest(RuntimeDashboardFixture):
    def test_rnnoise_sample_is_visible_and_unrelated_audio_is_excluded(self):
        noise, native, other = uuid.uuid4().hex, uuid.uuid4().hex, uuid.uuid4().hex
        self.send([self.span(noise, uuid.uuid4().hex[:16], {'name': 'voice.audio.sample',
                   'noise.engine': 'rnnoise', 'noise.status': 'fallback', 'noise.reason': 'overload'}),
                   self.span(other, uuid.uuid4().hex[:16], {'name': 'voice.audio.sample', 'direction': 'sender'})])
        self.send([self.span(native, uuid.uuid4().hex[:16], {'name': 'voice.audio.sample',
                   'noise.engine': 'rnnoise', 'noise.status': 'active', 'noise.fallback_frames': 'yes'})],
                  service='boohtacord-android', platform='android')

        def check():
            found = self.search(69, self.values())
            self.assertIn(noise, found)
            self.assertIn(native, found)
            self.assertNotIn(other, found)

        self.eventually(check)
