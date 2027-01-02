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


class CapacityFixtureTests(unittest.TestCase):
    def test_wait_for_all_twelve_lookups_and_reject_a_partial_wave(self):
        from unittest.mock import Mock, patch
        from .capacity import wait_for_lookups
        stack = Mock()
        stack.waiting.side_effect = [3, 11, 12]
        with patch('time.sleep'):
            wait_for_lookups(stack)
        self.assertEqual(stack.waiting.call_count, 3)
        stack.waiting.assert_called_with('users')
        stack.waiting.side_effect = None
        stack.waiting.return_value = 11
        with patch('time.sleep'), patch('time.monotonic', side_effect=[0, 4]):
            with self.assertRaises(AssertionError):
                wait_for_lookups(stack)

    def test_capacity_pool_is_opt_in_after_any_number_of_normal_starts(self):
        from unittest.mock import patch
        from .fixture import Stack, NativeContainers
        from tools.qa.nat20_admission.fixture import Stack as NatStack
        original = 'postgres://localhost/qa?sslmode=disable'
        for cls in (Stack, NatStack):
            stack = cls.__new__(cls)
            stack.environment = {'DATABASE_URL': original}
            stack.api = None
            seen = []
            def started():
                seen.append(stack.environment['DATABASE_URL'])
            with self.subTest(stack=cls), patch.object(NativeContainers, 'start_api', side_effect=started):
                stack.start_api()
                self.assertEqual(seen, [original])
                stack.restart_for_capacity()
                self.assertEqual(stack.environment['DATABASE_URL'], original)
                stack.restart()
                self.assertEqual(seen, [original, original+'&pool_max_conns=16', original])
            with patch.object(stack, 'restart', side_effect=RuntimeError), self.assertRaises(RuntimeError):
                stack.restart_for_capacity()
            self.assertEqual(stack.environment['DATABASE_URL'], original)
