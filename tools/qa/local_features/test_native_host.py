"""Native QA must use the same host resolution as its parent runner."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from . import native


class NativeHostTests(unittest.TestCase):
    def test_windows_inventory_resolves_sdk_outside_default_path(self):
        binary = 'Q:/Custom SDK/bin/flutter.bat'
        inventory = [{'id': 'windows', 'targetPlatform': 'windows-x64', 'isSupported': True}]
        with patch('tools.qa.local_features.selection.os', SimpleNamespace(name='nt')), \
                patch('shutil.which', return_value=binary), \
                patch('subprocess.check_output', return_value=json.dumps(inventory)) as call:
            native.verify_device('windows', 'windows')
            call.assert_called_once_with([binary, 'devices', '--machine'], text=True)

    def test_windows_drive_preserves_target_and_timeout(self):
        binary = 'Q:/Custom SDK/bin/flutter.bat'
        args = ['drive', '--target', 'integration_test/startup_retry_test.dart']
        with patch('tools.qa.local_features.selection.os', SimpleNamespace(name='nt')), \
                patch('shutil.which', return_value=binary), \
                patch('subprocess.Popen') as popen:
            popen.return_value.wait.return_value = 0
            popen.return_value.__enter__.return_value.wait.return_value = 0
            native.run_owned(['flutter', *args], timeout=1200)
            self.assertEqual(popen.call_args.args[0], [binary, *args])
            process = popen.return_value
            waits = [process.wait, process.__enter__.return_value.wait]
            self.assertTrue(any(wait.call_args and wait.call_args.kwargs.get('timeout') == 1200
                                for wait in waits))

    @unittest.skipUnless(os.name == 'posix', 'POSIX shell entrypoint')
    def test_check_prefers_selected_flutter_to_another_installation(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            entry = root / 'tools/qa/local_features/check.sh'
            entry.parent.mkdir(parents=True)
            entry.write_bytes(Path(__file__).with_name('check.sh').read_bytes())
            entry.with_name('run.py').write_text("import shutil\nprint(shutil.which('flutter'))\n")
            sdk = root / 'chosen SDK'
            fallback = root / 'other'
            for tool in (sdk / 'bin/flutter', fallback / 'flutter'):
                tool.parent.mkdir(parents=True, exist_ok=True)
                tool.touch(mode=0o755)
            env = dict(os.environ, PATH=f"{fallback}:{os.environ['PATH']}", FLUTTER_ROOT=str(sdk))
            selected = subprocess.check_output(['sh', str(entry)], env=env, text=True)
            self.assertEqual(selected.strip(), str(sdk / 'bin/flutter'))
