"""Native navigation and message-action workers must leave the caller's SDKs intact."""
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from tools.qa.local_features.native_environment import colima_native_environment
from tools.qa.message_actions import run_native as actions
from tools.qa.mobile_navigation import run_native as navigation


class NativeEnvironmentTests(unittest.TestCase):
    def test_preflight_failure_restores_missing_and_existing_variables(self):
        sdk = '/opt/homebrew/share/android-commandlinetools'
        expected = {
            'ANDROID_HOME': sdk,
            'ANDROID_SDK_ROOT': sdk,
            'JAVA_HOME': '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
            'DOCKER_CONTEXT': 'colima-boohtacord-qa',
        }
        args = SimpleNamespace(platform='android', device='test-only')
        for worker in (navigation, actions):
            for existing in (False, True):
                with self.subTest(worker=worker.__name__, existing=existing), patch.dict(os.environ):
                    for key in expected:
                        if existing:
                            os.environ[key] = 'caller-' + key
                        else:
                            os.environ.pop(key, None)
                    os.environ['PATH'] = '/caller/bin'
                    before = {key: os.environ.get(key) for key in (*expected, 'PATH')}

                    def reject_device(*_):
                        for key, value in expected.items():
                            self.assertEqual(os.environ[key], value)
                        self.assertEqual(os.environ['PATH'], sdk + '/platform-tools:/opt/homebrew/bin:/caller/bin')
                        raise ValueError('simulated preflight failure')

                    with patch.object(worker, 'verify_device', side_effect=reject_device):
                        with self.assertRaisesRegex(ValueError, 'simulated preflight failure'):
                            worker.execute(args, Path('unused'))

                    self.assertEqual({key: os.environ.get(key) for key in before}, before)

    def test_completed_scope_restores_only_owned_settings(self):
        with patch.dict(os.environ, {'DOCKER_CONTEXT': ''}):
            os.environ.pop('PATH', None)
            with colima_native_environment():
                self.assertEqual(os.environ['DOCKER_CONTEXT'], 'colima-boohtacord-qa')
                os.environ['QA_UNRELATED_CHANGE'] = 'kept'
            self.assertEqual(os.environ['DOCKER_CONTEXT'], '')
            self.assertNotIn('PATH', os.environ)
            self.assertEqual(os.environ['QA_UNRELATED_CHANGE'], 'kept')
