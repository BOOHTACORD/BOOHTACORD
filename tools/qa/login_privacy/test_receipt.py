"""An incomplete/incorrect runtime receipt cannot pass CI acceptance."""
import copy
import unittest
from .receipt import validate


def matrix():
    names = ['unknown', 'wrong', 'blocked-wrong', 'blocked-correct']
    for family in ('unknown', 'wrong', 'blocked-correct'):
        names += [family+f'-admitted-{index}' for index in range(1, 9)]
        names += [family+'-denied', family+'-still-denied', family+'-recovered']
    rows = []
    for name in names:
        limited = name.endswith('-denied')
        rows.append({'case': name, 'status': 429 if limited else 401,
                     'kdf_work': 0 if limited else 1, 'set_cookie': False,
                     'cache_control': 'no-store', 'milliseconds': 20,
                     'retry_after': ('29' if name.endswith('-still-denied') else '30') if limited else None,
                     'signature_sha256': 'a'*64})
    return rows+[{'case': 'foreign-origin', 'status': 403, 'set_cookie': False},
                 {'case': 'active-success', 'status': 204, 'authenticated': True,
                  'sessions_created': 1, 'cache_control': 'no-store'}]


class ReceiptTests(unittest.TestCase):
    def test_complete_and_reject_mutated_observations(self):
        original = matrix()
        self.assertIs(validate(original), original)
        for index, key, value in ((3, 'status', 403), (3, 'signature_sha256', 'b'*64),
                                  (0, 'cache_control', None), (0, 'set_cookie', True),
                                  (12, 'kdf_work', 1), (13, 'retry_after', '30'),
                                  (14, 'status', 429), (0, 'milliseconds', 10_001),
                                  (38, 'sessions_created', 0)):
            with self.subTest(index=index, key=key):
                rows = copy.deepcopy(original)
                rows[index][key] = value
                with self.assertRaises(AssertionError):
                    validate(rows)
        for rows in (original[:-1], original+[original[0]], list(reversed(original))):
            with self.assertRaises(AssertionError):
                validate(rows)
