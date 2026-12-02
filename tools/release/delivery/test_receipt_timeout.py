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
        output = receipt.build(outcomes(), self.failed_transfer(1800.01))
        self.assertEqual('FAIL', output['status'])
        self.assertEqual('UNKNOWN', output['remote_completion'])
        self.assertEqual('transfer_bundle', output['delivery']['phases'][-1]['phase'])
        self.assertEqual('timeout', output['delivery']['phases'][-1]['failure_code'])

    def test_invalid_elapsed_is_not_published(self):
        for elapsed in (-1, float('inf'), float('nan'), 3601, True):
            with self.subTest(elapsed=elapsed):
                self.assertNotIn('delivery', receipt.build(outcomes(), self.failed_transfer(elapsed)))
