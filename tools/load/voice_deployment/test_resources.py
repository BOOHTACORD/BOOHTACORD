"""Pin the observed Docker JSON shape and reject incomplete samples."""
import unittest
from unittest.mock import patch

from tools.load.voice_deployment.resources import ResourceSampleError, read_sample


def row(name):
    return {'Name': name, 'CPUPerc': '125.25%', 'MemUsage': '10MiB / 2GiB',
            'NetIO': '12kB / 2MB', 'PIDs': '34'}


class ResourceTests(unittest.TestCase):
    def test_wall_adjustment_does_not_move_resource_window(self):
        from .resource_window import ResourceWindow
        sample = ResourceWindow(None, None)
        sample.started, sample.finished = 900, 32000
        sample.rows = [dict(start_ms=i, end_ms=i + 100) for i in (950, 1000, 11000, 21000, 30999)]
        data = dict(monotonicStartMs=1000, monotonicEndMs=31000, wallElapsedMs=33164)
        result = sample.measurements(data, 30000)
        self.assertEqual(len(result['resource_samples']), 3)
        self.assertEqual(result['wall_clock_delta_ms'], 3164)
        for changes in (dict(monotonicStartMs=200), dict(monotonicEndMs=32400),
                        dict(monotonicEndMs=29200), dict(monotonicStartMs=None)):
            with self.assertRaisesRegex(RuntimeError, 'invalid-resource-window'):
                sample.measurements(dict(data, **changes), 30000)
        sample.rows.pop(2)
        with self.assertRaisesRegex(RuntimeError, 'insufficient-resource-samples'):
            sample.measurements(data, 30000)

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
