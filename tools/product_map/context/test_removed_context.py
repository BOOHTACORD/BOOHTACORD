"""Focused native tests for Git-proven removed paths in scenario context (issue #875)."""
import json
import subprocess
import tempfile
import unittest
from argparse import Namespace
from pathlib import Path
from unittest.mock import patch

from tools.product_map.context.removed_context import build_cli_context
from tools.product_map.context.source_state import SourceStateUnstable, capture
from tools.product_map.ownership.scopes import validate_feature_scopes

REMOVED = ['backend/internal/voice/leaf/handler.go', 'backend/internal/voice/leaf/service.go',
           'clients/flutter/lib/ios/dock.ts', 'clients/web/src/voice/dock.spec.ts', 'clients/web/src/voice/dock.ts']
WEB_TEST = 'clients/web/src/voice/dock.spec.ts'
FLUTTER_TEST = 'clients/flutter/test/voice_dock_test.dart'


class RemovedContextTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.git('init', '-q')
        self.git('config', 'user.email', 'test@example.invalid')
        self.git('config', 'user.name', 'test')
        for rel in ('clients/web/src/voice/dock.ts', WEB_TEST, 'clients/flutter/lib/ios/dock.ts', 'clients/flutter/lib/android/dock.ts',
                    FLUTTER_TEST, 'backend/internal/voice/leaf/service.go', 'backend/internal/voice/leaf/handler.go'):
            self.write(rel)
        self.registry_path = self.root / 'tools/qa/local_features/features.json'
        catalog = self.root / 'product-map/features/voice/controls.yaml'
        for target, document in ((self.registry_path, {'voice': self._group()}), (catalog, self._catalog())):
            target.parent.mkdir(parents=True)
            target.write_text(json.dumps(document), encoding='utf-8')
        self.git('add', '.')
        self.git('commit', '-qm', 'base')
        self.base = self.git('rev-parse', 'HEAD').decode('ascii').strip()

    def git(self, *args):
        return subprocess.run(['git', *args], cwd=self.root, check=True, capture_output=True).stdout

    def write(self, rel, text='content\n'):
        target = self.root / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding='utf-8')

    def _group(self):
        entries = {'web': ('clients/web/src/voice/dock.ts', [WEB_TEST]),
                   'ios': ('clients/flutter/lib/ios/dock.ts', [FLUTTER_TEST]),
                   'android': ('clients/flutter/lib/android/dock.ts', [FLUTTER_TEST])}
        return {'parity_review': {'issue': 875, 'decisions': dict.fromkeys(entries, 'implementation_and_regression')},
                'parity': [{'id': 'voice.controls', 'status': 'PARITY', 'expected': 'e', 'source': 's', 'shipped': 'sh',
                            'issue': 875, 'platforms': {name: {'conditions': 'c', 'runtime': 'NOT_RUN', 'entrypoint': entry,
                                                             'tests': tests} for name, (entry, tests) in entries.items()}}]}

    def _catalog(self):
        platforms = {name: {'applicability': 'SUPPORTED', 'state': 'NOT_STARTED', 'revision': None}
                     for name in ('web', 'windows', 'macos', 'android', 'ios')}
        leaves = {'cmp.web.voice_dock': ['clients/web/src/voice/dock.ts', WEB_TEST],
                  'cmp.ios.voice_dock': ['clients/flutter/lib/ios/dock.ts'],
                  'cmp.android.voice_dock': ['clients/flutter/lib/android/dock.ts'],
                  'cmp.backend.voice_leaf': ['backend/internal/voice/leaf/service.go', 'backend/internal/voice/leaf/handler.go']}
        return {'features': [{'id': 'voice.controls', 'components': sorted(leaves),
                              'parity_ids': ['voice.controls'], 'platforms': platforms,
                              'target_revision': None, 'behavior_revisions': [],
                              'owned_roots': [{'path': 'backend/internal/voice/leaf/', 'component': 'cmp.backend.voice_leaf'}]}],
                'components': [{'id': key, 'paths': paths} for key, paths in leaves.items()]}

    def context(self, **overrides):
        args = Namespace(feature=None, path=[WEB_TEST], base=self.base)
        for key, value in overrides.items():
            setattr(args, key, value)
        return build_cli_context(self.root, self.registry_path, args)

    def shape(self):
        self.git('rm', '-q', WEB_TEST)
        self.git('rm', '-q', '-r', 'backend/internal/voice/leaf')
        self.git('rm', '-q', 'clients/flutter/lib/ios/dock.ts')
        self.git('mv', 'clients/web/src/voice/dock.ts', 'clients/web/src/voice/dock_v2.ts')
        self.git('commit', '-qm', 'shape')

    def test_removed_files_and_ownership_leaf_are_proven_and_waived(self):
        self.shape()
        result = self.context()
        self.assertEqual(result['removed_runtime_paths'], REMOVED)
        self.assertEqual(result['coverage'], 'INCOMPLETE')
        self.assertTrue(all(f'removed tracked runtime path: {path}' in result['gaps'] for path in REMOVED))
        self.assertIn('unknown runtime path: clients/web/src/voice/dock_v2.ts', result['gaps'])
        self.assertIn(WEB_TEST, result['applicable_tests'])
        self.assertIn('clients/web/src/voice/dock_v2.ts', result['verification_paths'])
        self.assertEqual([command['argv'] for command in result['targeted_commands']],
                         [['flutter', 'test', '--no-pub', 'test/voice_dock_test.dart']])

    def test_clean_state_keeps_strict_defaults(self):
        result = self.context(feature='voice.controls', path=None)
        self.assertEqual(result['removed_runtime_paths'], [])
        self.assertFalse([gap for gap in result['gaps'] if gap.startswith('removed tracked runtime path:')])
        self.assertIn(WEB_TEST, result['applicable_tests'])

    def test_missing_ownership_root_needs_proven_removal_and_physical_absence(self):
        self.git('rm', '-q', '-r', 'backend/internal/voice/leaf')
        self.git('commit', '-qm', 'leaf')
        features = [{'id': 'voice.controls', 'components': ['cmp.backend.voice_leaf'],
                     'owned_roots': [{'path': 'backend/internal/voice/leaf/', 'component': 'cmp.backend.voice_leaf'}]}]
        removed = ('backend/internal/voice/leaf/service.go',)
        with self.assertRaises(ValueError):
            validate_feature_scopes(features, self.root)
        validate_feature_scopes(features, self.root, removed_paths=removed)
        self.write('backend/internal/voice/leaf', 'placeholder\n')
        with self.assertRaises(ValueError):
            validate_feature_scopes(features, self.root, removed_paths=removed)

    def test_stale_state_between_captures_is_rejected(self):
        self.shape()
        state = capture(self.root, self.base)
        with patch('tools.product_map.context.projection.capture',
                   return_value=dict(state, fingerprint='stale')):
            with self.assertRaises(SourceStateUnstable):
                self.context()
