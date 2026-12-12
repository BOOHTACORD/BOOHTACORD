import json
import unittest

from tools.product_map.context.check_commands import targeted_commands

WEB_A = 'clients/web/src/features/chat.spec.ts'
WEB_B = 'clients/web/src/features/dm.test.ts'
FLUTTER_A = 'clients/flutter/test/widgets/avatar_test.dart'
FLUTTER_B = 'clients/flutter/test/features/room_test.dart'

UNSAFE_PATHS = [
    '; rm -rf /',
    'clients/web/src/../secret.spec.ts',
    'clients/web/src/a\\b.spec.ts',
    'clients/web/src/x;rm -rf.spec.ts',
    'clients/web/src/$(id).spec.ts',
    'clients/web/src/**.spec.ts',
    'clients/web/src/.hidden.spec.ts',
    'clients/web/src/with space.spec.ts',
    'clients/web/tests/integration/room.spec.ts',
    'clients/web/src/notes.txt',
    'clients/flutter/integration_test/room_test.dart',
    'clients/flutter/../web/test/x_test.dart',
]


class TargetedCommandsTest(unittest.TestCase):
    def _both_commands(self, commands):
        web = [command for command in commands if command['cwd'] == '.']
        flutter = [command for command in commands if command['cwd'] == 'clients/flutter']
        self.assertEqual(len(web), 1)
        self.assertEqual(len(flutter), 1)
        return web[0], flutter[0]

    def test_deduplicates_and_sorts_argv(self):
        commands = targeted_commands([WEB_B, WEB_A, WEB_B, FLUTTER_B, FLUTTER_A, FLUTTER_A])
        web, flutter = self._both_commands(commands)
        self.assertEqual(web['argv'], [
            'npm', '--prefix', 'clients/web', 'test', '--',
            'src/features/chat.spec.ts', 'src/features/dm.test.ts',
        ])
        self.assertEqual(flutter['argv'], [
            'flutter', 'test', '--no-pub',
            'test/features/room_test.dart', 'test/widgets/avatar_test.dart',
        ])

    def test_exact_cwd_argv_prefixes_and_requires(self):
        web, flutter = self._both_commands(targeted_commands([WEB_A, FLUTTER_A]))
        self.assertEqual(web['argv'][:5], ['npm', '--prefix', 'clients/web', 'test', '--'])
        self.assertEqual(web['requires'], ['Node.js', 'npm', 'installed Web dependencies'])
        self.assertEqual(flutter['argv'], ['flutter', 'test', '--no-pub', 'test/widgets/avatar_test.dart'])
        self.assertEqual(flutter['requires'], ['Flutter SDK', 'resolved Flutter dependencies'])

    def test_only_present_groups_produce_commands(self):
        web_only = targeted_commands([WEB_A])
        self.assertEqual(len(web_only), 1)
        self.assertEqual(web_only[0]['cwd'], '.')
        flutter_only = targeted_commands([FLUTTER_A])
        self.assertEqual(len(flutter_only), 1)
        self.assertEqual(flutter_only[0]['cwd'], 'clients/flutter')

    def test_unsafe_and_unsupported_paths_are_excluded(self):
        self.assertEqual(targeted_commands(UNSAFE_PATHS), [])
        web, flutter = self._both_commands(targeted_commands(UNSAFE_PATHS + [WEB_A, FLUTTER_A]))
        self.assertEqual(web['argv'], ['npm', '--prefix', 'clients/web', 'test', '--', 'src/features/chat.spec.ts'])
        self.assertEqual(flutter['argv'], ['flutter', 'test', '--no-pub', 'test/widgets/avatar_test.dart'])

    def test_empty_input_returns_no_commands(self):
        self.assertEqual(targeted_commands([]), [])
        self.assertEqual(targeted_commands(None), [])

    def test_commands_are_json_safe_string_objects(self):
        for command in targeted_commands([WEB_A, FLUTTER_A]):
            self.assertEqual(set(command), {'cwd', 'argv', 'requires'})
            self.assertIsInstance(command['cwd'], str)
            self.assertTrue(all(isinstance(token, str) for token in command['argv']))
            self.assertTrue(all(isinstance(token, str) for token in command['requires']))
            self.assertEqual(json.loads(json.dumps(command)), command)


if __name__ == '__main__':
    unittest.main()
