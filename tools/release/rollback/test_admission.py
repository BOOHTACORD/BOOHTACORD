"""Admission refusal cases run by the rollback voice guard fixture."""
from pathlib import Path
import subprocess


class AdmissionCases:
    def test_unacquired_admission_does_not_restore_unchanged_services(self):
        def refused(command, *, env, check):
            Path(env['VOICE_PLATFORM_DELIVERY_PHASES']).write_text(
                'rollout_started 1\nmaintenance_requested 2\n')
            raise subprocess.CalledProcessError(76, command)
        self.run.side_effect = refused
        with self.assertRaisesRegex(RuntimeError, 'admission was not acquired'):
            self.rehearse()
        self.assertEqual(self.run.call_count, 1)
        self.verify.assert_not_called()

    def test_same_exit_after_switch_still_restores(self):
        def failed(command, *, env, check):
            from tools.release.install.timings import ORDER
            if self.run.call_count == 1:
                Path(env['VOICE_PLATFORM_DELIVERY_PHASES']).write_text(
                    ''.join(f'{name} {i}\n' for i, name in enumerate(ORDER[:6])))
                raise subprocess.CalledProcessError(76, command)
        self.run.side_effect = failed
        with self.assertRaises(subprocess.CalledProcessError):
            self.rehearse()
        self.assertEqual(self.run.call_count, 2)
        self.verify.assert_called_once()


def docker_without_worker(*args, **kwargs):
    if args[0] == 'ps' and 'label=com.docker.compose.service=join-sound-processor' in args:
        return ''
    if args[0] == 'compose' and 'config' in args:
        return '{"services":{"api":{}}}'
    if args[0] == 'compose' and args[-3:] == ('ps', '-q', 'api'):
        return 'one'
    raise AssertionError('Unexpected Docker operation')
