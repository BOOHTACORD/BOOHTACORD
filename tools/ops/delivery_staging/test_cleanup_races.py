"""A change after the first unlink must stop further transport cleanup."""
import os
import unittest
from unittest.mock import patch

from . import retention, test_retention


class CleanupRaceTests(unittest.TestCase):
    def setUp(self):
        self.attempt = t = test_retention.StagingTests()
        t.setUp()
        self.addCleanup(t.doCleanups)
        t.driver.write_bytes(b'driver')
        self.original = t.root / 'moved'

    def interrupt(self, after, update):
        unlink = os.unlink
        events = []

        def observe(name, *, dir_fd):
            unlink(name, dir_fd=dir_fd)
            events.append(name)
            if name == after.name:
                update()

        with patch.object(retention.os, 'unlink', side_effect=observe):
            row, = self.attempt.inspect(True)
        self.assertIn(after.name, events)
        self.assertEqual(row['reason'], 'changed')
        self.assertEqual(events[-1], after.name)

    def test_write_between_payloads_is_not_discarded(self):
        t = self.attempt

        def write():
            t.archive.write_bytes(b'resumed payload')
            os.utime(t.archive, (t.now, t.now))

        self.interrupt(t.driver, write)
        self.assertEqual(t.archive.read_bytes(), b'resumed payload')
        self.assertTrue(t.marker.exists())

    def test_replacement_at_same_size_and_mtime_is_preserved(self):
        t = self.attempt
        replacement = t.root / 'new'
        replacement.write_bytes(b'replace')
        stamp = t.archive.stat().st_mtime_ns
        os.utime(replacement, ns=(stamp, stamp))
        self.interrupt(t.driver, lambda: replacement.replace(t.archive))
        self.assertEqual(t.archive.read_bytes(), b'replace')
        self.assertTrue(t.marker.exists())

    def test_new_entry_cancels_further_removal(self):
        t = self.attempt
        extra = t.stage / 'unrelated'
        self.interrupt(t.driver, extra.touch)
        self.assertTrue(extra.exists())
        self.assertTrue(t.archive.exists())
        self.assertTrue(t.marker.exists())

    def test_changed_directory_permissions_stop_cleanup(self):
        t = self.attempt
        self.interrupt(t.driver, lambda: t.stage.chmod(0o750))
        self.assertTrue(t.archive.exists())

    def replace_directory(self):
        t = self.attempt
        t.stage.rename(self.original)
        t.stage.mkdir(mode=0o700)

    def test_replaced_directory_preserves_remaining_entries(self):
        t = self.attempt
        self.interrupt(t.driver, self.replace_directory)
        self.assertTrue(t.stage.is_dir())
        self.assertTrue((self.original / t.archive.name).exists())
        self.assertTrue((self.original / t.marker.name).exists())

    def test_replaced_empty_directory_is_not_reported_removed(self):
        t = self.attempt
        self.interrupt(t.marker, self.replace_directory)
        self.assertTrue(t.stage.is_dir())
        self.assertTrue(self.original.is_dir())

    def test_recreation_at_rmdir_does_not_claim_removed(self):
        t = self.attempt
        directory = type(t.stage)
        rmdir = directory.rmdir

        def recreate(path):
            rmdir(path)
            path.mkdir(mode=0o700)

        with patch.object(directory, 'rmdir', recreate):
            row, = t.inspect(True)
        self.assertEqual(row['reason'], 'changed')
        self.assertTrue(t.stage.is_dir())
