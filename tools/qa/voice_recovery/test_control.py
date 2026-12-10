"""Fault controls never operate on an unowned container."""
import time
from types import SimpleNamespace
import unittest
import urllib.error
import urllib.request
from unittest.mock import patch
from .control import outage_control


def request(config, path, token=None):
    req = urllib.request.Request(config['base']+path, data=b'',
        headers={'Authorization': 'Bearer '+(config['token'] if token is None else token)}, method='POST')
    try:
        with urllib.request.urlopen(req) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


class ControlTest(unittest.TestCase):
    def test_rejects_foreign_namespace(self):
        with self.assertRaises(ValueError), outage_control(SimpleNamespace(owner='production')):
            self.fail('Foreign namespace was accepted')

    def test_authentication_resource_and_label_guards(self):
        owner = 'qa-client-0123456789abcdef'
        stack = SimpleNamespace(owner=owner, resources=[('container', owner+'-api')])
        with patch('tools.qa.voice_recovery.control.inspect_owner') as inspect, \
                patch('tools.qa.voice_recovery.control.run') as execute, outage_control(stack) as config:
            self.assertEqual(request(config, '/stop-api', 'wrong'), 403)
            self.assertEqual(request(config, '/stop-db', config['token']), 404)
            self.assertEqual(request(config, '/stop-sfu', config['token']), 500)
            inspect.return_value = 'another-owner'
            self.assertEqual(request(config, '/stop-api', config['token']), 500)
            execute.assert_not_called()
            inspect.return_value = owner
            self.assertEqual(request(config, '/stop-api', config['token']), 204)
            self.assertEqual(config['timeout_ms'], 75000)
            self.assertEqual(execute.call_args.kwargs['timeout'], 35)
            self.assertEqual(execute.call_args.args[:4], ('docker', 'stop', '--time=0', owner+'-api'))


class StageDiagnosticsTest(unittest.TestCase):
    owner = 'qa-client-0123456789abcdef'

    def stack_with(self, role):
        return SimpleNamespace(owner=self.owner, resources=[('container', self.owner+'-'+role)])

    def records(self, config, count):
        deadline = time.monotonic() + 5
        while len(config['diagnostics']) < count and time.monotonic() < deadline:
            time.sleep(.01)
        return config['diagnostics']

    def test_success_records_bounded_stage_order(self):
        with patch('tools.qa.voice_recovery.control.inspect_owner', return_value=self.owner), \
                patch('tools.qa.voice_recovery.control.run'), outage_control(self.stack_with('api')) as config:
            self.assertEqual(request(config, '/start-api'), 204)
            records = self.records(config, 3)
        self.assertEqual([(r['stage'], r['outcome']) for r in records],
                         [('ownership', 'ok'), ('docker', 'ok'), ('ack', 'ok')])
        for record in records:
            self.assertEqual(set(record), {'stage', 'action', 'role', 'elapsed_ms', 'outcome'})
            self.assertEqual((record['action'], record['role']), ('start', 'api'))
            self.assertGreaterEqual(record['elapsed_ms'], 0)

    def test_ownership_failures_record_category_without_values(self):
        with patch('tools.qa.voice_recovery.control.inspect_owner', return_value='another-owner'), \
                patch('tools.qa.voice_recovery.control.run') as execute, outage_control(self.stack_with('api')) as config:
            self.assertEqual(request(config, '/stop-api'), 500)
            foreign, = config['diagnostics']
            self.assertEqual((foreign['stage'], foreign['outcome']), ('ownership', 'foreign'))
            self.assertEqual(set(foreign), {'stage', 'action', 'role', 'elapsed_ms', 'outcome'})
            execute.assert_not_called()
        with patch('tools.qa.voice_recovery.control.inspect_owner', return_value=self.owner), \
                patch('tools.qa.voice_recovery.control.run') as execute, outage_control(self.stack_with('api')) as config:
            self.assertEqual(request(config, '/stop-sfu'), 500)
            unowned, = config['diagnostics']
            self.assertEqual((unowned['stage'], unowned['outcome']), ('ownership', 'unowned'))
            self.assertEqual((unowned['action'], unowned['role']), ('stop', 'sfu'))
            execute.assert_not_called()

    def test_docker_failure_records_docker_stage_only(self):
        with patch('tools.qa.voice_recovery.control.inspect_owner', return_value=self.owner), \
                patch('tools.qa.voice_recovery.control.run', side_effect=OSError), outage_control(self.stack_with('api')) as config:
            self.assertEqual(request(config, '/start-api'), 500)
        self.assertEqual([(r['stage'], r['outcome']) for r in config['diagnostics']],
                         [('ownership', 'ok'), ('docker', 'command-failed')])

    def test_reply_disconnect_keeps_docker_success_separate(self):
        with patch('tools.qa.voice_recovery.control.inspect_owner', return_value=self.owner), \
                patch('tools.qa.voice_recovery.control.run') as execute, \
                patch('http.server.BaseHTTPRequestHandler.end_headers', side_effect=BrokenPipeError), \
                outage_control(self.stack_with('sfu')) as config:
            try:
                request(config, '/start-sfu')
            except Exception:
                pass  # The server-side disconnect can surface on the client in several forms.
            self.records(config, 3)
        execute.assert_called_once()
        self.assertEqual([(r['stage'], r['outcome']) for r in config['diagnostics']],
                         [('ownership', 'ok'), ('docker', 'ok'), ('ack', 'disconnected')])


if __name__ == '__main__':
    unittest.main()
