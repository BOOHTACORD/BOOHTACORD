"""Only limits and immutable image references may reach diagnostic output."""
import unittest
from unittest.mock import patch

from . import environment


class EnvironmentTest(unittest.TestCase):
    def collect(self, image):
        row = f'{image} 0 0 0 0 null ""'
        with patch.object(environment, 'owned', side_effect=lambda _, role: role) as owned, \
                patch.object(environment, '_read', side_effect=['4 8192', row, row, row]):
            result = environment.describe(None)
        self.assertEqual(owned.call_count, 3)
        return result

    def test_explicit_engine_and_unset_service_limits(self):
        image = 'sha256:' + 'a' * 64
        result = self.collect(image)
        self.assertEqual(result['engine_memory_bytes'], 8192)
        self.assertEqual(set(result['services']), {'api', 'sfu', 'db'})
        self.assertEqual(result['services']['api']['image'], image)
        self.assertIsNone(result['services']['db']['pids_limit'])

    def test_unexpected_output_fails_without_echo(self):
        with self.assertRaisesRegex(RuntimeError, '^invalid-service-limits$'):
            self.collect('unrelated-output')
