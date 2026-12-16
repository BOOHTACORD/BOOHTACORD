"""Pure policy regressions run without installing or shipping Electron in CI."""
from pathlib import Path
import subprocess
import unittest


class ElectronPolicyTests(unittest.TestCase):
    def test_real_node_policy_and_profile_negative_controls(self):
        root = Path(__file__).parent
        result = subprocess.run(
            ['node', '--test', str(root/'policy.test.cjs'), str(root/'profile.test.cjs'), str(root/'capture.test.cjs')],
            capture_output=True, text=True, timeout=30,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
