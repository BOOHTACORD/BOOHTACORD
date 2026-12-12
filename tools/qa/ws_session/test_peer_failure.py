import json
from pathlib import Path
import subprocess
import unittest
from .peer_failure import PeerOperationFailure


def failure(**changes):
    value=dict(kind='ConnectionError',phase='signal-connect',reason=6,http_status=500)
    value.update(changes)
    return PeerOperationFailure(value)


class PeerFailureTests(unittest.TestCase):
    def test_only_observed_transient_signal_server_statuses_qualify(self):
        for status in (500,502,503,504):
            self.assertTrue(failure(http_status=status).transient)
        for status in (None,0,200,401,403,404,409,429,'500',True):
            with self.subTest(status=status):
                self.assertFalse(failure(http_status=status).transient)

    def test_authorization_cancellation_data_and_unknown_failures_never_qualify(self):
        for change in [dict(reason=0),dict(reason=3),dict(reason=4),dict(reason=True),
                       dict(reason='6'),dict(phase='publish-data'),dict(phase='disconnect'),
                       dict(kind='TypeError'),dict(kind='private-value'),dict(phase='private-value')]:
            with self.subTest(change=change):
                self.assertFalse(failure(**change).transient)

    def test_error_retains_only_finite_metadata_not_messages_or_private_payload(self):
        error=failure(message='private-value',token='private-value',flags={'private-value':'private-value'})
        self.assertIsInstance(error,AssertionError)
        self.assertNotIn('private-value',str(error)+json.dumps(vars(error)))

    def test_real_node_status_parser(self):
        result=subprocess.run(['node','--test',str(Path(__file__).with_name('signal_failure.test.mjs'))],
                              capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
