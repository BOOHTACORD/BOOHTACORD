"""Regression checks for the cutover barrier and HTTP evidence."""
import copy
import unittest
from unittest.mock import Mock, patch

from .. import timings
from . import proxy, monitor


def upstream(dial):
    return {'handler': 'reverse_proxy', 'upstreams': [{'dial': dial}]}


class ProxyTest(unittest.TestCase):
    def setUp(self):
        self.group = {'routes': [upstream('api:8080') for _ in range(4)] +
                     [upstream('web:80'), upstream('livekit:7880')]}

        self.base = {'apps': {'http': {'servers': {'srv': {'routes': [{'handle': [self.group]}]}}}}}

    def test_only_app_dials_retry_and_no_replay_of_writes(self):
        result = proxy.policy(self.base)
        self.assertNotEqual(self.base, result)
        routes = result['apps']['http']['servers']['srv']['routes'][0]['handle'][0]['routes']
        self.assertEqual(self.group['routes'][-1], routes[-1])
        self.assertEqual(routes[0]['handle'][0]['rewrite'], {'method': 'GET', 'uri': '/api/v1/health'})
        self.assertEqual(routes[0]['handle'][0]['headers']['request']['delete'], ['*'])
        for route in routes[1:-1]:
            policy = route['load_balancing']
            self.assertEqual(policy['retry_match'], [{'method': ['GET', 'HEAD']}])
            self.assertEqual(policy['try_duration'], 12_000_000_000)
        with self.assertRaises(ValueError):
            proxy.policy({'routes': self.group['routes'][1:]})

    def test_idempotent_when_active_and_never_blindly_reload(self):
        ready = proxy.policy(self.base)
        idle = Mock(side_effect=ValueError('active'))
        with patch.object(proxy, 'read', side_effect=[self.base, ready, self.base, self.base,
                                                    self.base, {'unexpected': True}]), \
                patch.object(proxy, 'reload') as reload:
            proxy.ensure([], idle)
            idle.assert_not_called()
            with self.assertRaisesRegex(ValueError, 'active'):
                proxy.ensure([], idle)
            with self.assertRaises(ValueError):
                proxy.ensure([], idle)
            reload.assert_not_called()

    def test_remove_gate_after_switch_failure(self):
        with patch.object(proxy, 'command') as command:
            with self.assertRaises(RuntimeError):
                with proxy.barrier([]):
                    raise RuntimeError()
        self.assertEqual(command.call_args_list[0].args, ([], 'touch', '/tmp/handover-active'))
        command.assert_called_with([], 'rm', '-f', '/tmp/handover-active')

    def test_verify_after_reload(self):
        with patch.object(proxy, 'read', side_effect=[self.base] * 3), patch.object(proxy, 'reload') as reload:
            with self.assertRaises(ValueError):
                proxy.ensure([], Mock())
            reload.assert_called_once()


class HttpTest(unittest.TestCase):
    def test_transient_failure_not_hidden_by_recovery(self):
        with self.assertRaisesRegex(ValueError, 'HTTP'):
            with monitor.Monitor(Mock(side_effect=[True, True, False, True]), interval=0.01) as check:
                check.failed.wait(1)

    def test_preflight_unavailable_blocks_switch(self):
        for result in (TimeoutError(), [True, False]):
            with self.assertRaisesRegex(ValueError, 'HTTP'):
                with monitor.Monitor(Mock(side_effect=result)):
                    self.fail('Should block before switching')

    def test_receipt_rejects_missing_samples_and_preserves_legacy(self):
        voice = {'status': 'IDLE', 'participants': 0, 'samples': 3}
        legacy = timings.continuous([1, 2, 3, 4], voice)
        self.assertEqual(legacy, timings.validate(legacy))
        with monitor.Monitor(lambda path: True, interval=0.01) as check:
            check.progress()
        result = timings.continuous([1, 2, 3, 4], voice, check.receipt())
        self.assertEqual(result, timings.validate(result))
        for value in (0, True, -1):
            bad = copy.deepcopy(result)
            bad['http']['api_samples'] = value
            with self.assertRaises(ValueError):
                timings.validate(bad)
