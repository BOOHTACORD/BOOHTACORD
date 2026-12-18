"""Transfer attempts share one deadline and must prove the expected digest."""
from pathlib import Path
import tempfile
import unittest

from .commands import ExecutionFailed
from .resumable_upload import MAX_ATTEMPTS, upload

DESTINATION = '/tmp/voice-platform-delivery-' + 'b'*32 + '/' + 'a'*40 + '.release.tar.gz'
DIGEST = 'd'*64
CHECKSUM = f'{DIGEST}  {DESTINATION}\n'.encode()


class UploadTests(unittest.TestCase):
    def run_upload(self, executor, *, timeout=120, source=None):
        elapsed = [0]
        def delay(seconds):
            elapsed[0] += seconds

        def run(argv, budget, **kwargs):
            return executor(argv, budget, elapsed, **kwargs)

        with tempfile.TemporaryDirectory() as folder:
            local = Path(folder).resolve() / 'trusted bundle.tar.gz' if source is None else source
            if source is None:
                local.write_bytes(b'controlled bundle')
            upload(run, [], 'operator@127.0.0.1', 'operator@127.0.0.1', local,
                   DESTINATION, DIGEST, timeout, clock=lambda: elapsed[0], delay=delay)

    def test_interruption_does_not_restart_the_phase_deadline(self):
        budgets = []
        def execute(argv, budget, elapsed, **kwargs):
            budgets.append(budget)
            if len(budgets) == 1:
                elapsed[0] += 117
                raise ExecutionFailed('exit', 1)
            if argv[0] == 'sftp':
                self.assertTrue(kwargs['stdin'].read().startswith(b'reput '))
                return b''
            if 'sha256sum' in argv:
                return CHECKSUM
            return b'5\n'

        self.run_upload(execute)
        self.assertEqual([120, 2, 2, 2], budgets)

    def test_early_disconnect_before_remote_file_exists_restarts_put(self):
        commands = []
        def execute(argv, budget, elapsed, **kwargs):
            if argv[0] == 'sftp':
                commands.append(kwargs['stdin'].read().decode())
                if len(commands) == 1:
                    raise ExecutionFailed('exit', 1)
                return b''
            if 'sha256sum' in argv:
                return CHECKSUM
            return b'MISSING\n'

        self.run_upload(execute)
        self.assertEqual(2,len(commands))
        self.assertEqual(commands[0],commands[1])
        self.assertTrue(commands[1].startswith('put '))

    def test_lost_reply_after_complete_transfer_only_checks_digest(self):
        calls = []
        def execute(argv, budget, elapsed, **kwargs):
            calls.append(argv[0])
            if argv[0] == 'sftp':
                raise ExecutionFailed('exit', 1)
            if 'sha256sum' in argv:
                return CHECKSUM
            return str(len(b'controlled bundle')).encode()+b'\n'

        self.run_upload(execute)
        self.assertEqual(['sftp','ssh','ssh'],calls)

    def test_oversized_remote_transfer_fails_without_replacing_file(self):
        calls = []
        def execute(argv, budget, elapsed, **kwargs):
            calls.append(argv[0])
            if argv[0] == 'sftp':
                raise ExecutionFailed('exit', 1)
            return b'999999\n'

        with self.assertRaises(ExecutionFailed) as ctx:
            self.run_upload(execute)
        self.assertEqual('output',ctx.exception.code)
        self.assertEqual(['sftp','ssh'],calls)

    def test_repeated_exit_is_bounded_even_when_time_remains(self):
        calls = []
        def execute(argv, budget, elapsed, **kwargs):
            if argv[0]=='ssh': return b'MISSING\n'
            calls.append(argv[0])
            raise ExecutionFailed('exit', 1)

        with self.assertRaises(ExecutionFailed) as ctx:
            self.run_upload(execute, timeout=1000)
        self.assertEqual('exit', ctx.exception.code)
        self.assertEqual(['sftp']*MAX_ATTEMPTS, calls)

    def test_corrupt_remote_checksum_stops_without_another_upload(self):
        calls = []
        def execute(argv, budget, elapsed, **kwargs):
            calls.append(argv[0])
            return b'' if argv[0] == 'sftp' else b'corrupt checksum'

        with self.assertRaises(ExecutionFailed) as ctx:
            self.run_upload(execute)
        self.assertEqual('output', ctx.exception.code)
        self.assertEqual(['sftp','ssh'], calls)

    def test_relative_or_batch_command_path_cannot_start_a_process(self):
        for path in (Path('relative'), Path.cwd()/'line\n!private-command'):
            with self.subTest(path=path), self.assertRaises(ValueError):
                self.run_upload(lambda *a, **k: self.fail('unexpected execution'), source=path)


if __name__ == '__main__':
    unittest.main()
