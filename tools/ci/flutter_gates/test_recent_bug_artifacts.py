"""Retain the finite new bug-regression captures without opening arbitrary uploads."""
import unittest
from .artifacts import VISUALS
from tools.ci.artifact_policy.capture_inventory import complete


class RecentBugCaptureTests(unittest.TestCase):
    def test_reviewed_regression_images_are_required_and_unknown_images_rejected(self):
        required = {
            f'admin-search-{scale}-{inset}.png'
            for scale in (1.0, 1.3, 2.0) for inset in (0.0, 300.0)
        } | {'search-scope-48dp.png', 'revoked-image-pending-false.png',
             'revoked-image-pending-true.png', 'dm-attachment-send-jpeg.png',
             'dm-attachment-send-gif.png'}
        required.update(
            f'status-{width}-{phase}.png'
            for width in (1008, 1440)
            for phase in ('joining', 'listener', 'reconnecting')
        )
        required.update({
            'android-stop-retry.png', 'startup-retry.png', 'notification-retry.png',
            'actions-tree.png', 'actions-card.png', 'actions-viewer.png',
            'actions-members.png', 'actions-large.png', 'closure.png',
            'volume-initial.png', 'volume-muted.png', 'volume-restored.png', 'volume-warning.png',
        })
        self.assertFalse(required - set(VISUALS))
        complete('flutter', dict.fromkeys(VISUALS))
        for name in required:
            with self.subTest(missing=name), self.assertRaises(ValueError):
                complete('flutter', dict.fromkeys(set(VISUALS) - {name}))
        with self.assertRaises(ValueError):
            complete('flutter', dict.fromkeys((*VISUALS, 'revoked-image-user-upload.png')))


if __name__ == '__main__':
    unittest.main()
