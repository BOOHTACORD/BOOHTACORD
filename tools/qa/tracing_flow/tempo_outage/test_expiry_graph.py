"""Negative controls for outage trace selection and absence."""
import unittest
from urllib.error import HTTPError

from ..test_kick_graph import attrs, batch, encoded
from .expiry_graph import controls, observe_outage


def receipt():
    messages = []
    for index in range(1, 5):
        trace = f'{index:032x}'
        messages.append(dict(id=f'id-{index}', traceparent=f'00-{trace}-0123456789abcdef-01',
                             terminal=dict(trace=trace, id='fedcba9876543210', name='message.send', outcome='success')))
    return dict(actor='sender-account', target='receiver-account', messages=messages)


class ExpiryGraphTests(unittest.TestCase):
    def test_selects_two_controls_and_two_expired_candidates(self):
        healthy, expired = controls(receipt())
        self.assertEqual(list(healthy), [f'{index:032x}' for index in (1, 4)])
        self.assertEqual(expired, tuple(f'{index:032x}' for index in (2, 3)))

    def test_rejects_replayed_trace_identity(self):
        sample = receipt()
        sample['messages'][2]['traceparent'] = sample['messages'][1]['traceparent']
        with self.assertRaisesRegex(ValueError, 'invalid-traceparent'):
            controls(sample)

    def test_requires_actual_browser_terminal_from_both_outage_windows(self):
        sample = receipt()
        sample['messages'][2]['terminal'] = None
        with self.assertRaisesRegex(ValueError, 'missing-exact-relay-terminal'):
            controls(sample)

    def test_only_exact_http_404_proves_absence(self):
        code = 404

        def lookup(_key):
            raise HTTPError('http://127.0.0.1:24300', code, 'synthetic', None, None)

        sample = receipt()
        item = sample['messages'][1]
        self.assertEqual(observe_outage(sample, item, {}, lookup), 'absent')
        code = 503
        with self.assertRaises(HTTPError):
            observe_outage(sample, item, {}, lookup)
        with self.assertRaisesRegex(ValueError, 'invalid-outage-span-set'):
            observe_outage(sample, item, {}, lambda _key: {})

    def test_classifies_only_same_principal_fragments_as_partial(self):
        sample = receipt()
        item = sample['messages'][1]
        trace = item['terminal']['trace']
        span = dict(name='api.request', traceId=encoded(trace), spanId=encoded('0123456789abcdef'),
                    attributes=attrs(**{'user.id': sample['actor']}))
        doc = dict(batches=[batch('web', span)])
        self.assertEqual(observe_outage(sample, item, {}, lambda _key: doc), 'partial')
        span['attributes'] = attrs(**{'user.id': 'unrelated-account'})
        with self.assertRaisesRegex(ValueError, 'foreign-outage-principal'):
            observe_outage(sample, item, {}, lambda _key: doc)
