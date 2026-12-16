"""CPU normalization and PID lifecycle negative controls, no GUI required."""
from pathlib import Path
import subprocess
import unittest


class ResourceTests(unittest.TestCase):
    def test_resource_measurement(self):
        result = subprocess.run(
            ['node', '--test', str(Path(__file__).with_name('resources.test.cjs')), str(Path(__file__).with_name('measurement.test.cjs'))],
            capture_output=True, text=True, timeout=30,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
