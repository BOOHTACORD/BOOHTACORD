"""Timeout diagnostics remain visible after subprocess cleanup."""
import unittest

from . import receipt
from .test_receipt import outcomes, result


class TimeoutReceiptTests(unittest.TestCase):
    def failed_transfer(self, elapsed):
        value = result()
        value.pop('readback')
        value['status'] = 'FAIL'
        value['phases'] = value['phases'][:3]
        value['phases'][-1].update(status='FAIL', failure_code='timeout', elapsed_seconds=elapsed)
        return value

    def test_timeout_cleanup_overhead_preserves_failure_phase(self):
        output = receipt.build(outcomes(), self.failed_transfer(10800.01))
        self.assertEqual('FAIL', output['status'])
        self.assertEqual('UNKNOWN', output['remote_completion'])
        self.assertEqual('transfer_bundle', output['delivery']['phases'][-1]['phase'])
        self.assertEqual('timeout', output['delivery']['phases'][-1]['failure_code'])

    def test_invalid_elapsed_is_not_published(self):
        for elapsed in (-1, float('inf'), float('nan'), 12601, True):
            with self.subTest(elapsed=elapsed):
                self.assertNotIn('delivery', receipt.build(outcomes(), self.failed_transfer(elapsed)))

    def test_short_phase_does_not_inherit_transfer_budget(self):
        value = self.failed_transfer(1)
        value['phases'] = value['phases'][:1]
        value['phases'][0].update(status='FAIL', failure_code='timeout', elapsed_seconds=1900)
        self.assertNotIn('delivery', receipt.build(outcomes(), value))
