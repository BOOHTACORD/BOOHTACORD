"""Negative controls for wire flags and exact Grafana absence."""
import unittest
from urllib.error import HTTPError

from .mixed_graph import partition, require_absent, sampled_at_half


def sample_receipt():
    messages = []
    for index in range(1, 13):
        sampled = index <= 6
        trace = ('00000000' if sampled else '80000000') + f'{index:024x}'
        messages.append(dict(
            id=f'01020304-0506-4708-a90a-{index:012x}',
            traceparent=f'00-{trace}-0123456789abcdef-0{int(sampled)}',
            terminal=dict(trace=trace, id='fedcba9876543210') if sampled else None,
        ))
    return dict(actor='sender-account', target='receiver-account', messages=messages)


class MixedSamplingTests(unittest.TestCase):
    def test_strict_half_threshold(self):
        self.assertTrue(sampled_at_half('7ffffffe' + '0' * 24))
        self.assertFalse(sampled_at_half('7fffffff' + '0' * 24))

    def test_partitions_distinct_actual_flags(self):
        selected, rejected = partition(sample_receipt())
        self.assertEqual((len(selected), len(rejected)), (6, 6))

    def test_rejects_wire_flag_which_disagrees_with_policy(self):
        sample = sample_receipt()
        first = sample['messages'][0]
        first['traceparent'] = first['traceparent'][:-2] + '00'
        with self.assertRaisesRegex(ValueError, 'wrong-wire-decision'):
            partition(sample)

    def test_rejects_wrong_relay_terminal(self):
        sample = sample_receipt()
        sample['messages'][0]['terminal']['trace'] = 'f' * 32
        with self.assertRaisesRegex(ValueError, 'missing-exact-relay-terminal'):
            partition(sample)

    def test_rejects_reused_trace(self):
        sample = sample_receipt()
        sample['messages'][1]['traceparent'] = sample['messages'][0]['traceparent']
        with self.assertRaisesRegex(ValueError, 'duplicate-or-invalid-identity'):
            partition(sample)

    def test_only_exact_http_404_proves_absence(self):
        def lookup(_key):
            raise HTTPError('http://127.0.0.1:24300', 404, 'synthetic absence', None, None)

        require_absent(['a' * 32], lookup)
        with self.assertRaisesRegex(ValueError, 'unsampled-trace-stored'):
            require_absent(['b' * 32], lambda _key: {})
        with self.assertRaises(HTTPError):
            require_absent(['c' * 32], lambda _key: self.unavailable())

    @staticmethod
    def unavailable():
        raise HTTPError('http://127.0.0.1:24300', 503, 'synthetic outage', None, None)
