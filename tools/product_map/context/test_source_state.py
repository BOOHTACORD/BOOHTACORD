import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from tools.ci.preflight.inventory import inventory
from tools.product_map.context.source_state import SourceStateUnstable, capture


class SourceStateTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.git('init', '-q')
        self.git('config', 'user.email', 'test@example.invalid')
        self.git('config', 'user.name', 'test')
        (self.root / 'old.txt').write_text('old\n')
        self.git('add', 'old.txt')
        self.git('commit', '-qm', 'base')
        self.base = self.head()

    def git(self, *args):
        return subprocess.run(['git', *args], cwd=self.root, check=True, capture_output=True).stdout

    def head(self):
        return self.git('rev-parse', 'HEAD').decode('ascii').strip()

    def commit_file(self, name, path, text):
        (self.root / path).write_text(text)
        self.git('add', path)
        self.git('commit', '-qm', name)
        return self.head()

    def state(self):
        return capture(self.root, self.base)

    def test_clean_state_is_json_ready_and_repeat_is_stable(self):
        state = self.state()
        self.assertEqual(json.loads(json.dumps(state)), state)
        self.assertEqual([state[k] for k in ('head', 'base_commit', 'merge_base')], [self.base] * 3)
        self.assertEqual([state[k] for k in ('committed', 'staged', 'unstaged', 'untracked', 'paths')], [[]] * 5)
        self.assertEqual(state['fingerprint'], self.state()['fingerprint'])

    def test_divergent_base_reports_merge_base_not_base(self):
        self.git('checkout', '-q', '-b', 'side')
        side = self.commit_file('side', 'side.txt', 'side\n')
        self.git('checkout', '-q', '-')
        main = self.commit_file('main', 'main.txt', 'main\n')
        state = capture(self.root, side)
        self.assertEqual(state['base_commit'], side)
        self.assertEqual(state['merge_base'], self.base)
        self.assertEqual(state['committed'], ['main.txt'])
        self.assertEqual(state['head'], main)

    def test_committed_rename_and_deletion_keep_both_ends(self):
        base = self.commit_file('extra', 'gone.txt', 'gone\n')
        self.git('mv', 'old.txt', 'new.txt')
        self.git('rm', '-q', 'gone.txt')
        self.git('commit', '-qm', 'shape')
        state = capture(self.root, base)
        self.assertEqual(set(state['committed']), {'old.txt', 'new.txt', 'gone.txt'})

    def test_same_path_layers_survive_cancellation(self):
        clean = self.state()['fingerprint']
        (self.root / 'old.txt').write_text('staged\n')
        self.git('add', 'old.txt')
        (self.root / 'old.txt').write_text('worktree\n')
        layered = self.state()
        self.assertEqual([layered['staged'], layered['unstaged']], [['old.txt'], ['old.txt']])
        (self.root / 'old.txt').write_text('old\n')
        cancelled = self.state()
        self.assertEqual([cancelled[k] for k in ('staged', 'unstaged', 'paths')], [['old.txt']] * 3)
        self.assertEqual(self.git('diff', '--name-only', 'HEAD', '--'), b'')
        self.assertNotEqual(clean, layered['fingerprint'])
        self.assertNotEqual(layered['fingerprint'], cancelled['fingerprint'])

    def test_untracked_content_moves_fingerprint_without_new_paths(self):
        (self.root / 'extra.txt').write_text('first\n')
        first = self.state()
        (self.root / 'extra.txt').write_text('second\n')
        second = self.state()
        self.assertEqual([first['untracked'], second['untracked'], second['paths']], [['extra.txt']] * 3)
        self.assertNotEqual(first['fingerprint'], second['fingerprint'])
        self.assertEqual(second['fingerprint'], self.state()['fingerprint'])

    def test_new_head_moves_fingerprint(self):
        before = self.state()['fingerprint']
        self.commit_file('next', 'new.txt', 'new\n')
        self.assertNotEqual(before, self.state()['fingerprint'])

    def test_invalid_base_fails_and_helper_failures_are_preserved(self):
        for base in ('--help', 'master', 'a' * 39, 'g' * 40, 'A' * 40, ''):
            with self.subTest(base=base), self.assertRaises(ValueError):
                capture(self.root, base)
        with self.subTest(base='missing'), self.assertRaises(subprocess.CalledProcessError):
            capture(self.root, '0' * 40)
        self.git('-c', 'tag.gpgSign=false', 'tag', '-a', 'annotated', '-m', 'test')
        tag = self.git('rev-parse', 'refs/tags/annotated').decode('ascii').strip()
        with self.subTest(base='annotated-object'), self.assertRaises(ValueError):
            capture(self.root, tag)
        with self.subTest(base='absent-root'), self.assertRaises(OSError):
            capture(self.root / 'absent', self.base)

    def test_race_during_collection_surfaces_instability(self):
        first = inventory(self.root, self.base)
        with patch('tools.product_map.context.source_state.inventory',
                   side_effect=[first, dict(first, unstaged=['ghost.txt'])]):
            with self.assertRaises(SourceStateUnstable) as raised:
                capture(self.root, self.base)
        self.assertIn('changed', str(raised.exception))

    def test_disappearing_untracked_file_is_not_empty_scope(self):
        first = inventory(self.root, self.base)
        with patch('tools.product_map.context.source_state.inventory',
                   side_effect=[dict(first, untracked=['ghost.txt'])]):
            with self.assertRaises(FileNotFoundError):
                capture(self.root, self.base)
