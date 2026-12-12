"""Pin the observed Docker JSON shape and reject incomplete samples."""
import unittest
from unittest.mock import patch

from tools.load.voice_deployment.resources import ResourceSampleError, read_sample


def row(name):
    return {'Name': name, 'CPUPerc': '125.25%', 'MemUsage': '10MiB / 2GiB',
            'NetIO': '12kB / 2MB', 'PIDs': '34'}


class ResourceTests(unittest.TestCase):
    def sample(self, rows):
        with patch('tools.load.voice_deployment.resources.owned',
                   side_effect=lambda _stack, role: 'qa-' + role), \
             patch('tools.load.voice_deployment.resources._stats_rows', return_value=rows):
            return read_sample(object())

    def test_numeric_fields(self):
        actual = self.sample([row('qa-api'), row('qa-sfu'), row('qa-db')])
        self.assertEqual(list(actual), ['api', 'sfu', 'db'])
        self.assertEqual(actual['sfu'], {
            'cpu_percent': 125.25, 'memory_usage_bytes': 10485760,
            'memory_limit_bytes': 2147483648, 'network_rx_bytes': 12000,
            'network_tx_bytes': 2000000, 'pids': 34,
        })

    def test_rejects_bad_samples(self):
        original = [row('qa-api'), row('qa-sfu'), row('qa-db')]
        for row_change in (
            {'CPUPerc': 'NaN%'}, {'MemUsage': '10MiB / 0B'},
            {'NetIO': 'NaN / 2MB'}, {'PIDs': '-1'}, {'Name': 'unknown'},
            {'Name': 'qa-db'}, {'MemUsage': '10MiB'},
        ):
            with self.subTest(field=next(iter(row_change))):
                changed = [{**original[0], **row_change}, *original[1:]]
                with self.assertRaises(ResourceSampleError):
                    self.sample(changed)
        with self.assertRaises(ResourceSampleError):
            self.sample(original[:-1])


if __name__ == '__main__':
    unittest.main()
