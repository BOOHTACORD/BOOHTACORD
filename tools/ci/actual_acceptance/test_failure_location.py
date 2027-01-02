"""Keep a finite owned source location, never private stack paths or error text."""
from pathlib import Path
import tempfile
import unittest

from .failure_stage import last_failure_frame, last_failure_stage, last_short_stage_geometry


class FailureLocationTests(unittest.TestCase):
    def test_only_first_owned_frame_after_the_last_completed_stage_is_retained(self):
        for prefix in ('/home/private/project/', 'C:\\private\\project\\'):
            with tempfile.TemporaryDirectory() as directory:
                path = Path(directory)/'private.log'
                path.write_text('at media (tools/qa/critical_client_acceptance/media.mjs:1:1)\n'
                    'stage=roster-sfu-restored\nError: private token and message\n'
                    f' at rosterOutage ({prefix}tools/qa/critical_client_acceptance/roster_outage.mjs:40:5)\n'
                    ' at media (tools/qa/critical_client_acceptance/media.mjs:78:46)\n')
                self.assertEqual(last_failure_frame(path), {'file': 'roster_outage.mjs', 'line': 40})

    def test_unknown_locations_and_out_of_range_lines_are_not_published(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'private.log'
            path.write_text('stage=roster-sfu-restored\n'
                ' at secret (/private/account-name/unknown.mjs:9:2)\n'
                ' at bad (tools/qa/critical_client_acceptance/media.mjs:9999999:2)\n')
            self.assertIsNone(last_failure_frame(path))
            self.assertIsNone(last_failure_frame(None))

    def test_settings_failure_retains_only_owned_file_and_line(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'private.log'
            path.write_text('stage=settings-profile-open\nError: private message\n'
                ' at personalSettings (/private/tools/qa/client_lifecycle/settings_hierarchy.mjs:12:5)\n')
            self.assertEqual(last_failure_frame(path), {'file': 'settings_hierarchy.mjs', 'line': 12})

    def test_only_the_current_operation_can_supply_a_stage_or_frame(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'private.log'
            old = ('stage=actual-tempo-verified\n'
                   ' at foo (tools/qa/critical_client_acceptance/media.mjs:4:2)\n'
                   'stage=screen-share-short-height:{"height":42,"visibleHeight":2,'
                   '"dockHeight":3,"dockCoversStage":true}\n').encode()
            path.write_bytes(old+b'private bytes\xff\n')
            for reader in (last_failure_stage, last_failure_frame, last_short_stage_geometry):
                self.assertIsNone(reader(path, len(old)))
            for stage in ('auth-fixture', 'auth-healthy', 'auth-capacity', 'auth-capacity-unsaturated',
                          'auth-capacity-complete', 'auth-receipt', 'auth-cleanup', 'auth-stability'):
                path.write_bytes(old+('stage='+stage+'\nprivate text\n').encode())
                self.assertEqual(last_failure_stage(path, len(old)), stage)
                self.assertIsNone(last_failure_frame(path, len(old)))

    def test_auth_failure_only_keeps_an_owned_module_and_bounded_line(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'private.log'
            for frame in ('foreign.py:1', 'database.py:999999', 'run.py:0', '/private/run.py:1',
                          'wire.py:42 more data'):
                path.write_text('stage=auth-capacity-complete\nauth-frame='+frame+'\n')
                self.assertIsNone(last_failure_frame(path))
            path.write_text('stage=auth-capacity-complete\nauth-frame=database.py:17\n')
            self.assertEqual(last_failure_frame(path), {'file': 'database.py', 'line': 17})
