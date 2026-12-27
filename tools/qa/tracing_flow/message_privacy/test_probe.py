"""Synthetic negative controls for bounded, non-disclosing diagnostic checks."""
import unittest

from .probe import check_output, metric_ready


class PrivacyTests(unittest.TestCase):
    def test_private_values_are_never_printed(self):
        for value in ('dm-canary', 'thread-uuid', 'secret-test-password', 'peer-uuid'):
            for sample in (value, 'nested=' + value.upper(), 'prefix ' + value):
                with self.assertRaisesRegex(RuntimeError, '^private-diagnostic-value$'):
                    check_output(sample, [value])

    def test_sensitive_labels_and_headers(self):
        for text in ('Authorization: Bearer synthetic', 'Cookie: test=123',
                     'x{message_id="example"} 1', 'x{direct_message_id="example"} 1',
                     'x{user_id="example"} 1', 'x{session_id="example"} 1'):
            with self.assertRaisesRegex(RuntimeError, '^private-diagnostic-field$'):
                check_output(text, ['unrelated'])

    def test_require_real_application_samples(self):
        self.assertFalse(metric_ready(''))
        self.assertFalse(metric_ready('# HELP total boohtacord-api'))
        self.assertFalse(metric_ready('target_info{service_name="boohtacord-api"} 1'))
        self.assertTrue(metric_ready('http_count{service_name="boohtacord-api"} 1'))
        check_output('api.request status=201', ['unrelated'])
