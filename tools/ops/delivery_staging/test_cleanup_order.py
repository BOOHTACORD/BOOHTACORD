"""Transport cleanup must not depend on the directory enumeration order."""
from itertools import permutations
import os
import unittest
from unittest.mock import patch

from . import retention, test_retention


class CleanupOrderTests(unittest.TestCase):
    def test_driver_precedes_archive_and_marker_for_any_directory_order(self):
        t = test_retention.StagingTests()
        t.setUp()
        self.addCleanup(t.doCleanups)
        names = [entry.name for entry in (t.archive, t.driver, t.marker)]
        listing = os.listdir
        unlink = os.unlink
        for order in permutations(names):
            with self.subTest(order=order):
                t.stage.mkdir(mode=0o700, exist_ok=True)
                t.driver.write_bytes(b'driver')
                t.archive.write_bytes(b'partial')
                t.marker.touch(mode=0o600)

                def enumerate_remaining(fd):
                    actual = listing(fd)
                    self.assertFalse(set(actual) - set(order))
                    return [name for name in order if name in actual]

                with patch.object(retention.os, 'listdir', side_effect=enumerate_remaining), \
                        patch.object(retention.os, 'unlink', wraps=unlink) as remove:
                    row = retention.process(t.stage, t.lock, os.getuid(), t.now, True)
                self.assertEqual(row['reason'], 'removed')
                self.assertEqual([call.args[0] for call in remove.call_args_list],
                                 [t.driver.name, t.archive.name, t.marker.name])
                self.assertFalse(t.stage.exists())
