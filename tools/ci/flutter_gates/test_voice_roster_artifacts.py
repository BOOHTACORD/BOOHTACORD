"""Require the complete participant roster matrix at both text scales."""
import unittest
from .artifacts import VISUALS
from tools.ci.artifact_policy.capture_inventory import complete


class VoiceRosterCaptureTests(unittest.TestCase):
    def test_exact_roster_matrix(self):
        expected = {
            f'parity-voice-{size}-{width}x480-scale{scale}.png'
            for size in (1, 5, 10)
            for width in (320, 768, 1440)
            for scale in (1, 2)
        }
        actual = {name for name in VISUALS if name.startswith('parity-voice-') and name.split('-')[2].isdigit()}
        self.assertEqual(expected, actual)
        complete('flutter', dict.fromkeys(VISUALS))
        for missing in expected:
            with self.assertRaises(ValueError):
                complete('flutter', dict.fromkeys(set(VISUALS) - {missing}))
        with self.assertRaises(ValueError):
            complete('flutter', dict.fromkeys((*VISUALS, 'parity-voice-5-320x480-scale3.png')))
