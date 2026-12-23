"""The catalog intent is introduced by the master merge, not its PR head."""
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from . import prepare, readback


class ReadbackHistoryTests(unittest.TestCase):
    def test_promotion_merge_is_found_on_first_parent_of_later_deployment(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)

            def git(*args):
                return subprocess.check_output(
                    ['git', *args], cwd=root, stderr=subprocess.DEVNULL,
                    text=True).strip()

            git('init', '-q', '-b', 'master')
            git('config', 'user.email', 'fixture@example.invalid')
            git('config', 'user.name', 'Fixture')
            (root / 'baseline').write_text('base')
            git('add', 'baseline')
            git('commit', '-qm', 'base')
            git('switch', '-qc', 'promotion')
            path = 'deploy/client-updates/promotions/intent.json'
            intent = root / path
            intent.parent.mkdir(parents=True)
            intent.write_text('{}')
            git('add', path)
            git('commit', '-qm', 'candidate')
            candidate = git('rev-parse', 'HEAD')
            git('switch', '-q', 'master')
            git('merge', '--no-ff', '-qm', 'reviewed promotion', 'promotion')
            merged = git('rev-parse', 'HEAD')
            (root / 'baseline').write_text('later')
            git('commit', '-qam', 'later unrelated deployment')
            deployed = git('rev-parse', 'HEAD')
            self.assertEqual(git('log', '-1', '--format=%H', deployed, '--', path), candidate)
            with patch.object(prepare, 'ROOT', root):
                self.assertEqual(readback.introduced_revision(deployed, path), merged)
