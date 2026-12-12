import subprocess
import tempfile
import unittest
from pathlib import Path
from tools.ci.actual_acceptance.plan import select as actual_selection
from tools.ci.preflight.obligations import suspicious
from tools.ci.preflight.run import report


class ReportTest(unittest.TestCase):
    def test_secret_paths_and_runtime_outputs_are_flagged(self):
        for path in ['.env', 'deploy/.env.production', '.out/run.json', 'keys/server.key',
                     'secrets/production.json', '.aws/credentials', '.ssh/id_ed25519']:
            self.assertTrue(suspicious(path), path)
        self.assertFalse(suspicious('.env.example'))
        self.assertFalse(suspicious('evidence/ci/result.json'))

    def test_unavailable_scope_is_blocked(self):
        with tempfile.TemporaryDirectory() as root:
            result = report(Path(root), 'missing')
        self.assertEqual(result['decision'], 'COMMIT_BLOCKED')
        self.assertIn('scope', result['reason'])

    def test_policy_only_git_diff_selects_the_same_conservative_matrix_as_ci(self):
        paths = ('tools/ci/actual_acceptance/plan-v1.json',
                 'tools/ci/select_changes/dependencies.json')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)

            def git(*args):
                result = subprocess.check_output(['git', *args], cwd=root, text=True, stderr=subprocess.PIPE)
                return result.strip()

            git('init', '-q')
            git('config', 'user.email', 'probe@example.invalid')
            git('config', 'user.name', 'CI fixture')
            for path in paths:
                target = root / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(b'{}\n')
            git('add', '--', *paths)
            git('commit', '-qm', 'base')
            base = git('rev-parse', 'HEAD')
            for path in paths:
                (root / path).write_bytes(b'{ }\n')
            result = report(root, base)
        self.assertEqual(result['inventory']['unstaged'], list(paths))
        self.assertEqual(result['diff_check'], 'PASS')
        self.assertEqual(result['policy_changes'], list(paths))
        self.assertEqual(result['unknown_paths'], [])
        self.assertTrue(result['selection']['uncertain'])
        self.assertEqual(result['actual_acceptance'], actual_selection(None))

    def test_manual_checks_never_default_to_pass(self):
        from tools.ci.preflight.obligations import obligations
        for value in obligations(['docs/example.md']).values():
            self.assertEqual(value['status'], 'BLOCKED')
            self.assertTrue(value['action'])


if __name__ == '__main__':
    unittest.main()
