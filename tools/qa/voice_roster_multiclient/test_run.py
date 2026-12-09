"""Bound the roster runner's native/WSL selection and the checked-in scenario fixture."""
import importlib.util
import re
import unittest
from pathlib import Path
from unittest.mock import patch

from tools.qa.voice_roster_multiclient.run import browser_command, windows_path

SCENARIO = Path(__file__).with_name('scenario.cjs')
RUNNER = Path(__file__).with_name('run.py')


class RunnerSelectionTest(unittest.TestCase):
    def test_native_windows_launches_node_directly_with_native_paths(self):
        command = browser_command('Q:/repo/tools/qa/voice_roster_multiclient/scenario.cjs',
                                  'Q:/repo/.out/roster/input.json', 'Q:/repo/.out/roster/result.json', native=True)
        self.assertEqual(command, ['node', 'Q:/repo/tools/qa/voice_roster_multiclient/scenario.cjs',
                                   'Q:/repo/.out/roster/input.json', 'Q:/repo/.out/roster/result.json'])

    def test_wsl_keeps_the_windows_node_wrapper_and_converts_every_path(self):
        with patch('tools.qa.voice_roster_multiclient.run.subprocess.check_output',
                   return_value='C:/converted\n') as convert:
            command = browser_command('/repo/tools/qa/voice_roster_multiclient/scenario.cjs',
                                      '/repo/.out/roster/input.json', '/repo/.out/roster/result.json', native=False)
        self.assertEqual(command, ['/mnt/c/Windows/System32/cmd.exe', '/d', '/c', 'node',
                                   'C:/converted', 'C:/converted', 'C:/converted'])
        self.assertEqual(convert.call_count, 3)

    def test_windows_path_is_identity_natively_and_wslpath_under_wsl(self):
        self.assertEqual(windows_path('Q:/repo/.out/roster', native=True), 'Q:/repo/.out/roster')
        with patch('tools.qa.voice_roster_multiclient.run.subprocess.check_output',
                   return_value='M:/out/roster/\n') as convert:
            self.assertEqual(windows_path('/repo/.out/roster', native=False), 'M:/out/roster/')
        convert.assert_called_once_with(['wslpath', '-m', '/repo/.out/roster'], text=True)


class CheckedInFixtureTest(unittest.TestCase):
    def setUp(self):
        self.scenario = SCENARIO.read_text(encoding='utf-8')
        self.runner = RUNNER.read_text(encoding='utf-8')

    def test_scenario_requires_no_machine_specific_absolute_path(self):
        self.assertIsNone(re.search(r"""require\(\s*['"](?:[A-Za-z]:)?[\\/]""", self.scenario))

    def test_scenario_resolves_playwright_against_the_web_package(self):
        self.assertRegex(self.scenario,
                         r"""resolve\(__dirname, '\.\./\.\./\.\./clients/web/node_modules/playwright'\)""")

    def test_scenario_observer_uses_the_shared_roster_snapshot_vocabulary(self):
        self.assertIn('isRosterSnapshot(kind)', self.scenario)

    def test_runner_builds_npm_through_the_host_command_resolver(self):
        self.assertRegex(self.runner, r"""command_for_host\(\[\s*'npm'""")

    def test_runner_selects_the_registered_stack_for_each_host(self):
        def stack_module(native):
            spec = importlib.util.spec_from_file_location('roster_runner_probe', RUNNER)
            module = importlib.util.module_from_spec(spec)
            with patch('os.name', 'nt' if native else 'posix'):
                spec.loader.exec_module(module)
            return module.Stack.__module__

        self.assertEqual(stack_module(True), 'tools.qa.local_features.stack')
        self.assertEqual(stack_module(False), 'tools.qa.critical_client_acceptance.stack')


if __name__ == '__main__':
    unittest.main()
