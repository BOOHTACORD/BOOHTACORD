import tempfile
import unittest
import wave
from pathlib import Path

from .fixture import create_tones, validate_mode


class MicrophoneLab(unittest.TestCase):
    def test_require_named_probe_and_three_gain_windows_without_echoing_logs(self):
        import json
        from .fixture import measurements
        logs = [dict(type='testStart', test=dict(id=1, name='Windows microphone post-gain boundary on three live tracks')),
                dict(type='print', testID=1, message='irrelevant')]
        for gain in [100, 0, 100]:
            row = dict(rate=48000, blocks=190, before=20, after=20, rms=1, invalid=0, excess=0, nonzero=190)
            local = dict(row, nonzero=0, rms=0) if not gain else row
            value = dict(engine='rnnoise', gain=gain, meters=[local, row, row])
            logs.append(dict(type='print', testID=1, message=json.dumps(value)))
        logs.append(dict(type='testDone', testID=1, result='success', skipped=False, hidden=False))
        def output(values):
            return '\n'.join(map(json.dumps, values)).encode()
        report = measurements(output(logs), 'rnnoise')
        self.assertEqual(len(report), 3)
        self.assertNotIn('irrelevant', str(report))
        for bad in [logs[1:], logs[:-1], logs[:2] + logs[3:], logs[:-1] + [dict(logs[-1], skipped=True)]]:
            with self.assertRaises(RuntimeError):
                measurements(output(bad), 'rnnoise')

    def test_device_requires_an_explicit_windows_run(self):
        self.assertFalse(validate_mode('peers-only', 'nt'))
        self.assertFalse(validate_mode('peers-only', 'posix'))
        self.assertTrue(validate_mode('controlled-mic', 'nt'))
        for mode, host in [('controlled-mic', 'posix'), ('auto', 'nt'), ('', 'nt')]:
            with self.assertRaises(ValueError):
                validate_mode(mode, host)

    def test_tones_are_distinct_nonempty_mono_fixtures(self):
        with tempfile.TemporaryDirectory() as work:
            frames = []
            for path in create_tones(Path(work)):
                with wave.open(str(path), 'rb') as tone:
                    self.assertEqual((tone.getnchannels(), tone.getframerate()), (1, 48000))
                    frames.append(tone.readframes(48000))
            self.assertEqual(len(frames), 2)
            self.assertTrue(all(any(frame) for frame in frames))
            self.assertNotEqual(*frames)
