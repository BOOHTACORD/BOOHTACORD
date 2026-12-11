"""Resource samples must always represent current, complete observations."""
import json
import subprocess
import threading
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from tools.load.screen_share_matrix.l09_runtime import resources


def reading(identifier):
    return json.dumps(dict(ID=identifier, CPUPerc='7%', MemUsage='1MiB', NetIO='3kB', PIDs='2'))


class ResourceSamplingTest(unittest.TestCase):
    def setUp(self):
        self.ids = {'123456789abc': 'api', 'abcdef123456': 'sfu'}
        self.lab = SimpleNamespace(services={
            role: SimpleNamespace(container=key.ljust(64, 'd')) for key, role in self.ids.items()
        })
        self.complete = '\n'.join(map(reading, self.ids))
        self.timeout = subprocess.TimeoutExpired('docker stats', 8)
        self.stop = threading.Event()

    def observe(self, *responses):
        with patch.object(resources, 'docker', side_effect=responses) as run:
            row = resources.sample_resources(self.lab, self.stop)
        for call in run.call_args_list:
            self.assertEqual(call.args[:4], ('stats', '--no-stream', '--format', '{{json .}}'))
            self.assertEqual(set(call.args[4:]), {s.container for s in self.lab.services.values()})
            self.assertEqual(call.kwargs['timeout'], 8)
        return row, run.call_count

    def test_success_is_not_retried(self):
        row, calls = self.observe(self.complete)
        self.assertEqual(calls, 1)
        self.assertEqual(set(row['containers']), {'api', 'sfu'})
        self.assertNotIn('retryAfter', row)

    def test_one_timeout_can_recover_with_a_new_measurement(self):
        row, calls = self.observe(self.timeout, self.complete)
        self.assertEqual(calls, 2)
        self.assertEqual(row['retryAfter'], 'TimeoutExpired')
        self.assertGreaterEqual(row['retryDelaySeconds'], 0)
        self.assertNotIn('sampleError', row)
        self.assertEqual(row['containers']['api']['CPUPerc'], '7%')

    def test_second_timeout_keeps_failure_visible(self):
        row, calls = self.observe(self.timeout, self.timeout)
        self.assertEqual(calls, 2)
        self.assertEqual(row['sampleError'], 'TimeoutExpired')
        self.assertEqual(row['retryAfter'], 'TimeoutExpired')
        self.assertNotIn('containers', row)

    def test_stop_during_timeout_prevents_another_attempt(self):
        self.stop.set()
        row, calls = self.observe(self.timeout)
        self.assertEqual(calls, 1)
        self.assertEqual(row['sampleError'], 'TimeoutExpired')

    def test_corruption_incomplete_and_other_errors_are_not_retried(self):
        for value in ['bad', '', reading('123456789abc'), reading('unowned'),
                      self.complete + '\n' + reading('123456789abc'), OSError('private')]:
            with self.subTest(value=value):
                row, calls = self.observe(value)
                self.assertEqual(calls, 1)
                self.assertIn('sampleError', row)
                self.assertNotIn('containers', row)
                self.assertNotIn('private', json.dumps(row))

    def test_no_call_without_an_unambiguous_owned_container_set(self):
        for services in [{}, {'a': SimpleNamespace(container='')},
                         {'a': SimpleNamespace(container='123456789abc'.ljust(64, 'a')),
                          'b': SimpleNamespace(container='123456789abc'.ljust(64, 'b'))}]:
            with self.subTest(services=services), patch.object(resources, 'docker', return_value='') as run:
                row = resources.sample_resources(SimpleNamespace(services=services), self.stop)
                run.assert_not_called()
                self.assertIn('sampleError', row)

    def test_bad_json_types_never_kill_the_background_collector(self):
        for payload in ['null', '[]', '{"ID":null}', '{"ID":100}', '{"ID":{}}']:
            with self.subTest(payload=payload):
                row, calls = self.observe(payload)
                self.assertEqual(calls, 1)
                self.assertIn('sampleError', row)

    def test_double_timeout_preserves_first_attempt_delay(self):
        with patch.object(resources.time, 'monotonic', side_effect=[0, 8, 16]):
            row, _ = self.observe(self.timeout, self.timeout)
        self.assertEqual(row['retryDelaySeconds'], 8)

    def test_shutdown_before_retry_does_not_claim_a_retry(self):
        self.stop.set()
        row, _ = self.observe(self.timeout)
        self.assertNotIn('retryAfter', row)
