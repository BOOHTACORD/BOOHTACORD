"""A synthetic good receipt plus mutations tests the validator, not runtime success."""
import copy
import unittest
from .receipt import validate


def matrix():
    names = ['healthy-login']+['kdf-burst']*12+['capacity-recovered']
    for table in ('maintenance_admission', 'users', 'sessions'):
        names += ['locked-'+table, 'recovered-'+table]
    names += ['paused-database', 'recovered-database', 'cancelled-users', 'recovered-cancel-users',
              'cancelled-sessions', 'recovered-cancel-sessions', 'slow-body', 'recovered-slow-body',
              'malformed-body', 'recovered-malformed-body', 'foreign-origin', 'recovered-foreign-origin']
    rows = []
    for index, name in enumerate(names):
        if name.startswith('cancelled-'):
            rows.append({'case': name, 'status': 'CLIENT_CLOSED', 'waiters_after_cancel': 0,
                         'session_delta': 0, 'kdf_work': int(name.endswith('sessions'))})
            continue
        success = name in ('healthy-login', 'capacity-recovered') or name.startswith('recovered-')
        code = None if success else ('AUTH_BUSY' if name == 'kdf-burst' else
               'MAINTENANCE_UNAVAILABLE' if name in ('locked-maintenance_admission', 'paused-database') else 'AUTH_UNAVAILABLE')
        row = {'case': name, 'status': 204 if success else 503, 'set_cookie': success,
               'error_code': code, 'retry_after': None if success else '1', 'cache_control': 'no-store',
               'milliseconds': 20 if success or name == 'kdf-burst' else 5000, 'session_delta': int(success),
               'kdf_work': int(name == 'locked-sessions')}
        if name == 'kdf-burst' and index <= 4:
            row.update(status=401, error_code='UNAUTHENTICATED', retry_after=None)
        if name in ('malformed-body', 'foreign-origin'):
            row.update(status=400 if name == 'malformed-body' else 403,
                       error_code='VALIDATION_FAILED' if name == 'malformed-body' else 'FORBIDDEN',
                       milliseconds=20, retry_after=None)
        rows.append(row)
    rows[12].update(capacity_rejections=8, kdf_work=4, active=0, waiting=0, capacity=4)
    return rows


class ReceiptTests(unittest.TestCase):
    def test_complete_and_reject_missing_or_false_observations(self):
        original = matrix()
        self.assertIs(validate(original), original)
        for index, key, value in ((14, 'status', 500), (14, 'cache_control', None),
                                  (18, 'session_delta', 1), (18, 'set_cookie', True),
                                  (20, 'retry_after', None), (22, 'waiters_after_cancel', 1),
                                  (24, 'kdf_work', 0), (26, 'milliseconds', 10_000),
                                  (12, 'active', 1), (12, 'kdf_work', 5),
                                  (28, 'milliseconds', 10_000), (30, 'status', 204)):
            rows = copy.deepcopy(original)
            rows[index][key] = value
            with self.subTest(index=index, key=key), self.assertRaises(AssertionError):
                validate(rows)
        for rows in (original[:-1], original+[original[0]], list(reversed(original))):
            with self.assertRaises(AssertionError):
                validate(rows)


    def test_invalid_receipt_retains_only_an_owned_assertion_location(self):
        import contextlib
        import io
        from .run import report_location

        stream = io.StringIO()
        try:
            validate([])
        except AssertionError as error:
            with contextlib.redirect_stdout(stream):
                report_location(error)
        self.assertRegex(stream.getvalue(), r'\Aauth-frame=receipt\.py:[1-9][0-9]{0,3}\n\Z')
