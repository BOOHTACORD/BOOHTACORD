import subprocess
import unittest

from . import selection


class CaptureBatchTests(unittest.TestCase):
    def test_windows_preserves_order_and_spaces_and_bounds_utf16_length(self):
        tests = [f'test/emoji 🎙 room/screen_{i}_test.dart' for i in range(500)]
        batches = list(selection.capture_batches(tests, system='nt'))
        self.assertGreater(len(batches), 1)
        self.assertEqual(len({name for name, _ in batches}), len(batches))
        self.assertEqual([path for _, command in batches for path in command[2:]], tests)
        for name, command in batches:
            self.assertTrue(selection.records_test_summary(name))
            self.assertEqual(command[:2], ['flutter', 'test'])
            self.assertGreater(len(command), 2)
            line = subprocess.list2cmdline(command)
            self.assertLessEqual(len(line.encode('utf-16-le')), 2 * 6000)

    def test_existing_single_command_and_non_windows_invocation_unchanged(self):
        for system, tests in [('nt', []), ('nt', ['test/short.dart']),
                              ('posix', ['test/long.dart'] * 800)]:
            self.assertEqual(list(selection.capture_batches(tests, system=system)), [
                ('flutter-component-captures', ['flutter', 'test', *tests]),
            ])

    def test_each_batch_rejects_missing_summaries_skips_and_failures(self):
        name = 'flutter-component-captures-2'
        for status, output, expected in [
            (0, '', ('BLOCKED', None)),
            (0, '00:01 +99 ~1: All tests passed!', ('BLOCKED', 1)),
            (1, '00:01 +99: All tests passed!', ('FAIL', None)),
            (0, '00:01 +99: All tests passed!', ('PASS', 0)),
        ]:
            self.assertEqual(selection.flutter_stage_result(name, status, output), expected)


    def test_unit_and_selected_captures_can_publish_the_same_checkpoint(self):
        import json
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import patch
        from . import run

        def publish(command, *, env, stdout, **kwargs):
            folder = Path(env['BOOHTACORD_VISUAL_CAPTURE_DIR'])
            folder.mkdir(parents=True, exist_ok=True)
            checkpoint = folder / 'screen-share.png'
            self.assertFalse(checkpoint.exists(), f'Duplicate checkpoint {checkpoint}')
            checkpoint.touch()
            stdout.write('00:01 +1: All tests passed!\n')
            stdout.flush()
            return subprocess.CompletedProcess(command, 0)

        with TemporaryDirectory() as work:
            runner = Path(work) / 'tools/qa/local_features/run.py'
            runner.parent.mkdir(parents=True)
            catalog = {'screen': {'flutter': ['test/screen_test.dart']}}
            runner.with_name('features.json').write_text(json.dumps(catalog))
            with patch.object(run, '__file__', str(runner)), \
                    patch('sys.argv', ['run', '--platform', 'ios', '--base', '']), \
                    patch.object(run, 'devices', return_value={}), \
                    patch.object(run, 'source_identity', return_value={}), \
                    patch.object(run, 'source_stability', return_value={}), \
                    patch.object(run, 'write_report', return_value={'status': 'BLOCKED'}) as report, \
                    patch.object(run.subprocess, 'run', side_effect=publish):
                run.main()
            images = report.call_args.args[-1]
            self.assertEqual(len({path.parent for _, path in images}), 2)
