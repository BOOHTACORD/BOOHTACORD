import unittest

from .browser_namespace import IsolationUnavailable, browser_command


class BrowserNamespaceTest(unittest.TestCase):
    def test_disabled_preserves_the_command(self):
        command = ['node', 'playwright', 'test']
        self.assertEqual(browser_command('web-accessibility', command, {}, system='linux'), command)

    def test_enabled_isolates_component_browser_without_shell_interpolation(self):
        command = ['node', 'playwright', 'test', '--grep', 'literal $(not-a-command)']
        result = browser_command('web-accessibility', command, {'BOOHTACORD_QA_ISOLATE_BROWSER': '1'},
                                 system='linux', find=lambda name: '/bin/' + name)
        self.assertEqual(result, ['/bin/unshare', '--net', '/bin/sh', '-c',
                                  '"$1" link set lo up && shift && exec "$@"', 'qa-browser', '/bin/ip', *command])

    def test_build_unit_livekit_and_real_stack_keep_their_network(self):
        env = {'BOOHTACORD_QA_ISOLATE_BROWSER': '1'}
        for name in ('web-unit', 'web-build', 'web-screen_profile', 'web-real-stack-1440', 'android-runtime'):
            with self.subTest(name=name):
                self.assertEqual(browser_command(name, ['node', 'test'], env, system='linux'), ['node', 'test'])

    def test_requested_but_unavailable_isolation_fails_closed(self):
        env = {'BOOHTACORD_QA_ISOLATE_BROWSER': '1'}
        with self.assertRaises(IsolationUnavailable):
            browser_command('web-accessibility', ['node'], env, system='win32')
        with self.assertRaises(IsolationUnavailable):
            browser_command('web-accessibility', ['node'], env, system='linux', find=lambda _: None)


if __name__ == '__main__':
    unittest.main()
