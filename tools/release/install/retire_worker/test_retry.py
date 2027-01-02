"""A signed API/Web pair does not prove that the old processor stopped."""
import unittest
from unittest.mock import patch

from ..docker import deploy, verify_running
from .test_transition import CID, DIGEST, Fixture, release


class RetryTests(Fixture, unittest.TestCase):
    def test_failed_retirement_cannot_be_bypassed_by_a_two_component_retry(self):
        target = release(False)
        self.stuck = True
        with self.assertRaisesRegex(ValueError, 'Worker still active'):
            deploy(self.root, target, release(True))
        self.assertIn('switch', self.events)
        self.assertEqual(self.cid, CID)

        # current_manifest derives its selection from the newly switched API and Web.
        for current in (target, None):
            with self.subTest(current=current):
                self.events.clear()
                with patch('tools.release.install.docker.prepare_rollout') as cold:
                    with self.assertRaisesRegex(ValueError, 'Unexpected active worker'):
                        deploy(self.root, target, current)
                    cold.assert_not_called()
                self.assertEqual(self.events, ['ps'])
                self.assertEqual(self.cid, CID)
        self.cid = ''
        self.events.clear()
        deploy(self.root, target, target)
        self.assertEqual(self.events, ['ps', 'switch', 'ps'])

    def test_worker_appearing_during_a_pair_switch_is_never_stopped(self):
        self.cid = ''
        with patch('tools.release.install.docker.switch.apply', side_effect=lambda *_: setattr(self, 'cid', CID)):
            with self.assertRaisesRegex(ValueError, 'Unexpected active worker'):
                deploy(self.root, release(False), release(False))
        self.assertEqual(self.events, ['ps', 'ps'])
        self.assertEqual(self.cid, CID)

    def test_fresh_readback_detects_unexpected_worker_even_with_matching_digests(self):
        overlays = []
        def inspect(*args):
            if args[0] == 'ps':
                return self.docker(*args)
            if args[0] == 'compose':
                overlays.append(str(self.root / 'deploy/join-sounds/compose.yaml') in args)
                return args[-1]
            if args[0] == 'inspect' and args[2] == '{{.Config.Image}}':
                return f'voice-platform-{args[-1]}@{DIGEST}'
            return DIGEST

        with patch('tools.release.install.docker.docker', side_effect=inspect):
            with self.assertRaisesRegex(ValueError, 'Unexpected active worker'):
                verify_running(self.root, release(False))
            self.assertEqual(self.cid, CID)
            verify_running(self.root, release(True))
            self.cid = ''
            verify_running(self.root, release(False))
        self.assertEqual(self.events, ['ps', 'ps'])
        self.assertEqual(overlays, [False, False, True, True, True, False, False])
