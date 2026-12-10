import subprocess
import tempfile
import unittest
from pathlib import Path

from tools.product_map.catalog.validation import _path
from tools.product_map.context.removed_paths import removed_runtime_paths
from tools.product_map.context.source_state import capture
from tools.verify.client_parity.policy import validate as validate_parity


class RemovedRuntimePathsTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.git('init', '-q')
        self.git('config', 'user.email', 'test@example.invalid')
        self.git('config', 'user.name', 'test')
        for rel in ('clients/web/src/old.ts', 'clients/web/src/deleted.ts',
                    'docs/evidence/note.md'):
            self.write(rel, 'content\n')
        self.git('add', '.')
        self.git('commit', '-qm', 'base')
        self.base = self.head()

    def git(self, *args):
        return subprocess.run(['git', *args], cwd=self.root, check=True,
                              capture_output=True).stdout

    def head(self):
        return self.git('rev-parse', 'HEAD').decode('ascii').strip()

    def write(self, rel, text):
        target = self.root / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)

    def shape(self):
        self.git('mv', 'clients/web/src/old.ts', 'clients/web/src/moved.ts')
        self.git('rm', '-q', 'clients/web/src/deleted.ts')
        self.git('rm', '-q', 'docs/evidence/note.md')
        self.git('commit', '-qm', 'shape')

    def test_only_old_regular_files_are_returned(self):
        self.shape()
        self.write('clients/web/src/untracked.ts', 'untracked\n')
        result = removed_runtime_paths(self.root, capture(self.root, self.base))
        self.assertEqual(result, ['clients/web/src/deleted.ts', 'clients/web/src/old.ts'])

    def test_absent_path_not_present_at_merge_base_is_excluded(self):
        self.shape()
        state = capture(self.root, self.base)
        state['paths'] = sorted(set(state['paths']) | {'clients/web/src/never-tracked.ts'})
        result = removed_runtime_paths(self.root, state)
        self.assertNotIn('clients/web/src/never-tracked.ts', result)
        self.assertEqual(result, ['clients/web/src/deleted.ts', 'clients/web/src/old.ts'])

    def test_git_arguments_are_batched_for_many_removed_paths(self):
        paths = [f'clients/web/src/bulk/long_fixture_name_for_windows_argument_limits_{index:04d}.ts'
                 for index in range(520)]
        for relative in paths:
            self.write(relative, 'fixture\n')
        self.git('add', '--', 'clients/web/src/bulk')
        self.git('commit', '-qm', 'bulk baseline')
        base = self.head()
        for relative in paths:
            (self.root / relative).unlink()
        self.assertEqual(removed_runtime_paths(self.root, capture(self.root, base)), paths)

    def test_component_path_validator_is_strict_and_waives_exact_absent_path(self):
        self.git('mv', 'clients/web/src/old.ts', 'clients/web/src/moved.ts')
        self.git('commit', '-qm', 'move')
        with self.assertRaises(ValueError):
            _path(self.root, 'clients/web/src/old.ts')
        _path(self.root, 'clients/web/src/old.ts', removed_paths=('clients/web/src/old.ts',))
        _path(self.root, 'clients/web/src/moved.ts')

    def test_parity_policy_is_strict_and_waives_exact_absent_path(self):
        self.write('clients/web/src/web.ts', 'w\n')
        self.write('clients/flutter/ios.ts', 'i\n')
        self.write('clients/flutter/android.ts', 'a\n')
        self.git('mv', 'clients/web/src/old.ts', 'clients/web/src/moved.ts')
        self.git('commit', '-qm', 'move')
        platform = {'conditions': 'c', 'runtime': 'NOT_RUN'}
        catalog = {'feature': {
            'parity_review': {'issue': 1, 'decisions': {name: 'implementation_and_regression'
                                                         for name in ('web', 'ios', 'android')}},
            'parity': [{'id': 'scenario', 'status': 'PARITY', 'expected': 'e', 'source': 's',
                        'shipped': 'sh', 'issue': 2, 'platforms': {
                            'web': dict(platform, entrypoint='clients/web/src/old.ts',
                                        tests=['clients/web/src/web.ts']),
                            'ios': dict(platform, entrypoint='clients/flutter/ios.ts',
                                        tests=['clients/flutter/ios.ts']),
                            'android': dict(platform, entrypoint='clients/flutter/android.ts',
                                            tests=['clients/flutter/android.ts'])}}]}}
        with self.assertRaises(ValueError):
            validate_parity(catalog, self.root)
        validate_parity(catalog, self.root, removed_paths=('clients/web/src/old.ts',))
