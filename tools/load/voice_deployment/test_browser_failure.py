import json
import unittest

from tools.load.voice_deployment.browser_failure import BrowserFailure


def stderr(**extra):
    item = {'ordinal': 64, 'phase': 'voice-ready', 'elapsedMs': 22000,
            'measured': {'leaseStatus': 201, 'errorKind': 'TimeoutError'}}
    return 'voice-actor-failure=' + json.dumps({**item, **extra}) + '\njoin-listener'


class BrowserFailureTests(unittest.TestCase):
    def test_retains_typed_details_only(self):
        actual = BrowserFailure(stderr(measured={
            'leaseStatus': 201, 'errorKind': 'TimeoutError',
            'unbounded': 'https://localhost:4810/no-output', 'shape': [3, 5],
        }))
        self.assertEqual(str(actual), 'join-listener')
        self.assertEqual(actual.detail, {
            'ordinal': 64, 'phase': 'voice-ready', 'elapsed_ms': 22000,
            'measured': {'leaseStatus': 201, 'errorKind': 'TimeoutError',
                         'unbounded': None, 'shape': None},
        })

    def test_rejects_non_actor_payload(self):
        self.assertIsNone(BrowserFailure(stderr(ordinal=101)).detail)
        self.assertIsNone(BrowserFailure(stderr(phase='untrusted-answer')).detail)
        self.assertIsNone(BrowserFailure('voice-actor-failure={\njoin-listener').detail)
        self.assertEqual(str(BrowserFailure('unexpected <browser detail>')), 'browser-failure')


if __name__ == '__main__':
    unittest.main()
