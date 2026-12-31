import base64
import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

from . import push


def example():
    return dict(NOTIFICATION_NAMESPACE='production', NOTIFICATION_RELAY_ORIGIN='https://push.example.org',
                NOTIFICATION_RELAY_PUBLIC_KEY=base64.urlsafe_b64encode(bytes(range(224, 256))).decode().rstrip('='),
                FIREBASE_APP_ID='1:123456789:android:abcde012345', FIREBASE_SENDER_ID='123456789',
                FIREBASE_API_KEY='AIza'+'X'*35, FIREBASE_PROJECT_ID='sample-project')


class PushTest(unittest.TestCase):
    def test_official_preflight(self):
        for raw in ('', 'disabled', '{"private_key":"never-print"}', json.dumps(example())):
            with patch.dict(os.environ, {'ANDROID_PUSH_CONFIG': raw}):
                if raw == 'disabled' or raw == json.dumps(example()):
                    push.check(allow_disabled=True)
                if raw != json.dumps(example()):
                    with self.assertRaises(ValueError) as failure:
                        push.check()
                    self.assertNotIn('never-print', str(failure.exception))
        raw = json.dumps(example()).replace('{', '{"FIREBASE_PROJECT_ID":"hidden",')
        with self.assertRaises(ValueError):
            push.decode(raw, debug=False)

    def test_build_inputs_only_and_cleanup(self):
        with patch.dict(os.environ, {'ANDROID_PUSH_CONFIG': json.dumps(example())}):
            with push.arguments(debug=False) as args:
                self.assertEqual(len(args), 1)
                self.assertTrue(args[0].startswith('--dart-define-from-file='))
                path = Path(args[0].split('=', 1)[1])
                self.assertEqual(json.loads(path.read_text()), dict(example(), NOTIFICATION_ANDROID_ENABLED='true'))
            self.assertFalse(path.exists())

    def test_off_or_missing(self):
        with patch.dict(os.environ, {}, clear=True):
            with push.arguments(debug=True) as args:
                self.assertEqual(args, ())
            with self.assertRaises(ValueError), push.arguments(debug=False, official=True):
                pass
            os.environ['ANDROID_PUSH_CONFIG'] = 'disabled'
            with push.arguments(debug=False, official=True) as args:
                self.assertEqual(args, ())

    def test_invalid_fails_without_exposing_values(self):
        for bad in [dict(NOTIFICATION_NAMESPACE='staging'), dict(FIREBASE_PROJECT_ID=''),
                    dict(NOTIFICATION_RELAY_PUBLIC_KEY=example()['NOTIFICATION_RELAY_PUBLIC_KEY']+'='),
                    dict(NOTIFICATION_RELAY_PUBLIC_KEY='invalid'), dict(NOTIFICATION_RELAY_ORIGIN='https://a.org:8443'),
                    dict(FIREBASE_API_KEY='bad'), dict(FIREBASE_SENDER_ID='9'),
                    dict(NOTIFICATION_RELAY_ORIGIN='http://invalid'), dict(NOTIFICATION_RELAY_ORIGIN='https://user@host'),
                    dict(NOTIFICATION_RELAY_ORIGIN='https://example.org/path'), dict(private_key='secret-marker'),
                    dict(FIREBASE_APP_ID='1:123456789:ios:aa')]:
            with self.subTest(fields=list(bad)), self.assertRaisesRegex(ValueError, '^Invalid Android push configuration$'):
                push.decode(json.dumps(dict(example(), **bad)), debug=False)
        self.assertEqual(push.decode(json.dumps(dict(example(), NOTIFICATION_NAMESPACE='staging')),
                                     debug=True)['NOTIFICATION_NAMESPACE'], 'staging')
