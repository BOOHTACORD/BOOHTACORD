"""Unit tests for the source-bound advisory in tools/ci/select_changes/registry_advisory.py."""
import unittest
from unittest.mock import patch

from tools.ci.select_changes import registry_advisory


def _report():
    return {'conservative': False, 'reason': None, 'legacy_uncertain': False, 'applicable': True,
            'base': 'b' * 40, 'head': 'h' * 40, 'fingerprint': 'fp1',
            'legacy_gates': ['g1'], 'actual_acceptance': 'acc'}


def _advice(comparison, added):
    return {'mode': 'scope', 'scenarios': [{'comparison': comparison,
            'platforms': {'linux': {'addedTests': added}}}]}


class BlobBytesTest(unittest.TestCase):
    def test_regular_blob_bytes_are_accepted(self):
        data = (b'100644 blob aaa\tweb/tests/a.py' + b'\0'
                + b'100755 blob bbb\tweb/tests/b.py' + b'\0')
        with patch.object(registry_advisory, 'git', return_value=data) as fake:
            ok, reason = registry_advisory._blobs('root', 'sha', ['web/tests/a.py', 'web/tests/b.py'])
        self.assertTrue(ok)
        self.assertIsNone(reason)
        fake.assert_called_once_with('root', 'ls-tree', '-z', 'sha', '--',
                                     'web/tests/a.py', 'web/tests/b.py')

    def test_non_regular_entries_and_missing_paths_are_rejected(self):
        data = b'040000 tree ccc\tweb/tests' + b'\0'
        with patch.object(registry_advisory, 'git', return_value=data):
            ok, reason = registry_advisory._blobs('root', 'sha', ['web/tests/a.py'])
        self.assertFalse(ok)
        self.assertIn('web/tests/a.py', reason)


class WorkingSourceTest(unittest.TestCase):
    def _advise(self, drift_during_files):
        report = _report()
        changes = [{'path': 'web/a.py'}]
        state = {'checked': False}
        def inventory(root, base):
            return [{'path': 'moved.py'}] if state['checked'] else changes
        def files(root, candidates):
            state['checked'] = drift_during_files
            return True, None
        with patch.object(registry_advisory, 'observe', return_value=report), \
            patch.object(registry_advisory, 'inventory', side_effect=inventory), \
            patch.object(registry_advisory, 'snapshot', return_value='fp1'), \
            patch.object(registry_advisory, '_working', return_value=b'{}'), \
            patch.object(registry_advisory, 'parse_record', return_value={}), \
            patch.object(registry_advisory, 'load_curated_catalog', return_value={}), \
            patch.object(registry_advisory, 'registry_targets',
                        return_value=_advice('base_to_working', ['web/tests/new.py'])), \
            patch.object(registry_advisory, '_files', side_effect=files):
            return registry_advisory.advisory('root', report['base'], 'working')

    def test_clean_source_keeps_verified_candidates(self):
        result = self._advise(drift_during_files=False)
        self.assertEqual(result['advice']['mode'], 'scope')
        self.assertEqual(result['runnable_added_tests'], ['web/tests/new.py'])
        self.assertIsNone(result['reason'])

    def test_drift_at_final_candidate_check_withholds_all(self):
        result = self._advise(drift_during_files=True)
        self.assertEqual(result['advice']['mode'], 'conservative')
        self.assertIn('drifted', result['advice']['reason'])
        self.assertEqual(result['runnable_added_tests'], [])
        self.assertEqual(result['advice']['scenarios'], [])
        self.assertEqual(result['advice']['proposed_gates'], ['g1'])
        self.assertEqual(result['advice']['proposed_acceptance'], 'acc')


class HeadSourceTest(unittest.TestCase):
    def _advise(self, ls_tree, advice=None, moved=False, move_during_blobs=False):
        report = _report()
        state = {'head': b'x' * 40 if moved else b'h' * 40}
        def fake_git(root, *args):
            if args[0] == 'ls-tree':
                state['head'] = b'x' * 40 if move_during_blobs else state['head']
                return ls_tree
            return state['head']
        with patch.object(registry_advisory, 'observe', return_value=report), \
            patch.object(registry_advisory, '_show', return_value=b'{}'), \
            patch.object(registry_advisory, 'read_previous_catalog', return_value={}), \
            patch.object(registry_advisory, 'parse_record', return_value={}), \
            patch.object(registry_advisory, 'resolve_catalog', return_value={}), \
            patch.object(registry_advisory, 'registry_targets',
                        return_value=advice or _advice('base_to_head', ['web/tests/new.py'])), \
            patch.object(registry_advisory, 'git', side_effect=fake_git):
            return registry_advisory.advisory('root', report['base'], 'head')

    def test_clean_head_keeps_verified_candidates(self):
        result = self._advise(b'100644 blob aaa\tweb/tests/new.py' + b'\0')
        self.assertEqual(result['advice']['mode'], 'scope')
        self.assertEqual(result['runnable_added_tests'], ['web/tests/new.py'])

    def test_candidates_require_regular_blobs_at_final_check(self):
        result = self._advise(b'040000 tree ccc\tweb/tests' + b'\0')
        self.assertEqual(result['advice']['mode'], 'scope')
        self.assertEqual(result['runnable_added_tests'], [])
        self.assertIn('regular blob', result['reason'])

    def test_head_moved_during_blob_check_discards_advice(self):
        result = self._advise(b'100644 blob aaa\tweb/tests/new.py' + b'\0', move_during_blobs=True)
        self.assertEqual(result['advice']['mode'], 'conservative')
        self.assertEqual(result['runnable_added_tests'], [])
        self.assertIn('head moved', result['advice']['reason'])

    def test_non_scope_advice_still_requires_stable_head(self):
        idle = {'mode': 'idle', 'scenarios': []}
        stable = self._advise(b'', advice=idle)
        moved = self._advise(b'', advice=idle, moved=True)
        self.assertEqual((stable['advice']['mode'], stable['runnable_added_tests']), ('idle', []))
        self.assertEqual((moved['advice']['mode'], moved['runnable_added_tests']), ('conservative', []))

if __name__ == '__main__': unittest.main()
