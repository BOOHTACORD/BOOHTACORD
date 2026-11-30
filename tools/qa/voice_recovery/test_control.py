"""Fault controls never operate on an unowned container."""
from types import SimpleNamespace
import unittest
import urllib.error
import urllib.request
from unittest.mock import patch
from .control import outage_control


class ControlTest(unittest.TestCase):
    def test_rejects_foreign_namespace(self):
        with self.assertRaises(ValueError), outage_control(SimpleNamespace(owner='production')):
            self.fail('Foreign namespace was accepted')

    def test_authentication_resource_and_label_guards(self):
        owner = 'qa-client-0123456789abcdef'
        stack = SimpleNamespace(owner=owner, resources=[('container', owner+'-api')])
        with patch('tools.qa.voice_recovery.control.output') as inspect, \
                patch('tools.qa.voice_recovery.control.run') as execute, outage_control(stack) as config:
            def request(path, token):
                req = urllib.request.Request(config['base']+path, data=b'',
                    headers={'Authorization': 'Bearer '+token}, method='POST')
                try:
                    with urllib.request.urlopen(req) as response:
                        return response.status
                except urllib.error.HTTPError as error:
                    return error.code
            self.assertEqual(request('/stop-api', 'wrong'), 403)
            self.assertEqual(request('/stop-db', config['token']), 404)
            self.assertEqual(request('/stop-sfu', config['token']), 500)
            inspect.return_value = 'another-owner'
            self.assertEqual(request('/stop-api', config['token']), 500)
            execute.assert_not_called()
            inspect.return_value = owner
            self.assertEqual(request('/stop-api', config['token']), 204)
            self.assertEqual(execute.call_args.args[:4], ('docker', 'stop', '--time=0', owner+'-api'))


if __name__ == '__main__': unittest.main()
