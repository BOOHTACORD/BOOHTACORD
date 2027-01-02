import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from tools.qa.critical_client_acceptance import issue785_android_flutter_background_pair as listener
from tools.qa.critical_client_acceptance import issue785_android_flutter_uplink_pair as publisher


class WindowsPairTests(unittest.TestCase):
    def setUp(self):
        self.tools = {'flutter': 'Q:/Custom SDK/bin/flutter.bat', 'npm': 'Q:/Node Tools/npm.cmd'}
        self.enterContext(patch('tools.qa.local_features.selection.os', SimpleNamespace(name='nt')))
        self.enterContext(patch('shutil.which', side_effect=self.tools.get))

    def test_listener_and_publisher_start_drive_with_the_selected_sdk(self):
        for runner, target in [
            (listener, 'integration_test/issue785_background_listener_pair_test.dart'),
            (publisher, 'integration_test/issue785_background_microphone_uplink_test.dart'),
        ]:
            with self.subTest(target=target), patch('subprocess.Popen') as popen:
                args = ['flutter', 'drive', '--target', target, '-d', 'emulator-5554']
                env, output = {}, object()
                root = Path('Q:/Custom repo')
                proc = runner.start_flutter_drive(root, args, env, output)
                self.assertIs(proc, popen.return_value)
                popen.assert_called_once_with(
                    [self.tools['flutter'], *args[1:]], cwd=root/'clients/flutter',
                    env=env, stdout=output, stderr=subprocess.STDOUT, text=True,
                )

    def test_web_build_uses_npm_cmd_with_owned_origin(self):
        with patch('subprocess.run') as run:
            publisher.build_web_client('Q:/Custom repo', 'https://localhost:4810')
        self.assertEqual(run.call_args.args[0], [self.tools['npm'], 'run', 'build'])
        self.assertEqual(run.call_args.kwargs['env']['VITE_PUBLIC_ORIGIN'], 'https://localhost:4810')

    def test_product_apk_build_uses_the_same_sdk(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            apk = root/'clients/flutter/build/app/outputs/flutter-apk/app-debug.apk'
            apk.parent.mkdir(parents=True)
            apk.write_bytes(b'fake fixture')
            with patch('subprocess.run', return_value=SimpleNamespace(returncode=0)) as run:
                publisher.build_normal_product_apk(root, root)
            self.assertEqual(run.call_args.args[0], [
                self.tools['flutter'], 'build', 'apk', '--debug', '--no-pub',
            ])

    def test_windows_uses_the_portable_proxy_and_local_docker_context(self):
        from tools.qa.critical_client_acceptance.stack import Stack as CriticalStack
        from tools.qa.local_features.stack import Stack as PortableStack
        for runner in (listener, publisher):
            self.assertIs(type(runner.pair_stack(Path('repo'), Path('out'), 'win32')), PortableStack)
            self.assertIs(type(runner.pair_stack(Path('repo'), Path('out'), 'darwin')), CriticalStack)
            self.assertEqual(runner.docker_context('win32', {}), 'desktop-linux')
            self.assertEqual(runner.docker_context('win32', {'DOCKER_CONTEXT': 'default'}), 'default')
            self.assertEqual(runner.docker_context('darwin', {}), 'colima-boohtacord-qa')

    def test_device_metadata_is_collected_from_the_selected_emulator(self):
        def adb(device, *args):
            self.assertEqual(device, 'emulator-5554')
            if args == ('emu', 'avd', 'name'):
                return SimpleNamespace(stdout='BOOHTACORD_QA_LOCAL\r\nOK\r\n')
            self.assertEqual(args[:2], ('shell', 'getprop'))
            return SimpleNamespace(stdout={
                'ro.build.version.release': '15\n', 'ro.build.version.sdk': '35\n',
                'ro.product.cpu.abi': 'x86_64\n', 'ro.product.model': 'Android SDK\n',
            }[args[2]])

        for runner in (listener, publisher):
            data = runner.device_environment(adb, 'emulator-5554')
            self.assertEqual(data['runtime'], 'Android 15 / API 35 x86_64 emulator')
            self.assertEqual(data['model'], 'Android SDK')
            self.assertEqual(data['avd'], 'BOOHTACORD_QA_LOCAL')
            self.assertFalse(data['physical_device'])
            with self.assertRaises(ValueError):
                runner.device_environment(lambda *a: SimpleNamespace(stdout=''), 'emulator-5554')

    def test_uplink_source_counts_staged_unstaged_and_new_product_files(self):
        for status in (b'', b'M  backend/main.go\0', b' M clients/web/a.ts\0',
                       b'?? clients/flutter/new.dart\0'):
            with self.subTest(status=status), patch('subprocess.check_output',
                                                   side_effect=['a'*40 + '\n', status]) as read:
                info = publisher.product_source(Path('repo'))
                self.assertEqual(info['working_tree_head'], 'a'*40)
                self.assertEqual(info['working_tree_clean_product_source'], not status)
                command = read.call_args.args[0]
                self.assertEqual(command[:2], ['git', 'status'])
                self.assertIn('--untracked-files=all', command)
                self.assertTrue({'clients', 'backend', 'contracts'} <= set(command))
