"""The finite acceptance must reject missing protection, never just count rows."""
import copy
import unittest
from unittest.mock import patch
from .measure import finite
from .receipt import validate


def fixture():
    rows = []
    for name in ('nat-forward', 'nat-reverse'):
        rows.append(dict(case=name, successes=20, accounts=20, cookies=20, sessions=20, kdf=20))
    for name in ('source-exhausted', 'global-exhausted', 'fresh-source-denied',
                 'midpoint-source', 'midpoint-global', 'account-denied', 'account-kept'):
        rows.append(dict(case=name, status=429, retry=150 if name.startswith('midpoint') else 300,
                         cookie=False, kdf=0, cache='no-store'))
    rows += [dict(case='global-burst', admitted=8, denied=8, sessions=0, kdf=0),
             dict(case='source-store-full', active=10000, capacity=10000),
             dict(case='protected-source-kept', saturation_delta=0, status=429),
             dict(case='existing-source-kept', saturation_delta=0, status=429),
             dict(case='source-recovered', status=204, kdf=1, sessions=1, cookie=True),
             dict(case='global-recovered', status=400, kdf=0),
             dict(case='capacity-recovered-source', status=400, kdf=0, saturated_delta=0, age=301),
             dict(case='account-failures', statuses=[401]*8, kdf=8, cookies=0),
             dict(case='account-neighbor', status=204, kdf=1, sessions=1, cookie=True),
             dict(case='account-churn', statuses=[401]*20, kdf=20, sessions=0),
             dict(case='account-recovered', status=204, kdf=1, sessions=1, cookie=True, age=31),
             dict(case='untrusted-spoof', admitted=32, denied=2, kdf=0),
             dict(case='caddy-spoof', statuses=[429]*3, kdf=0),
             dict(case='trusted-boundary', admitted=32, denied=3, fresh=400, kdf=0),
             dict(case='malformed-fallback', admitted=32, denied=3, kdf=0),
             dict(case='metrics-finite', series=40, unsafe_labels=0)]
    rows.append(dict(case='healthy-login', status=204, set_cookie=True, session_delta=1))
    for index in range(12):
        rows.append(dict(case='kdf-burst', status=401 if index < 4 else 503,
                         error_code='UNAUTHENTICATED' if index < 4 else 'AUTH_BUSY',
                         set_cookie=False, retry_after=None if index < 4 else '1', cache_control='no-store'))
    rows[-1].update(kdf_work=4, capacity_rejections=8, active=0, waiting=0, capacity=4)
    rows.append(dict(case='capacity-recovered', status=204, set_cookie=True, session_delta=1))
    order = ['nat-forward', 'nat-reverse', 'source-exhausted', 'global-burst', 'global-exhausted',
             'source-store-full', 'protected-source-kept', 'existing-source-kept', 'fresh-source-denied',
             'midpoint-source', 'midpoint-global', 'source-recovered', 'global-recovered',
             'capacity-recovered-source', 'account-failures', 'account-denied', 'account-neighbor',
             'account-churn', 'account-kept', 'account-recovered', 'untrusted-spoof', 'caddy-spoof',
             'trusted-boundary', 'malformed-fallback', 'metrics-finite', 'healthy-login']
    fixed = {row['case']: row for row in rows if row['case'] != 'kdf-burst'}
    fixed['account-denied']['retry'], fixed['account-kept']['retry'] = 30, 28
    fixed['fresh-source-denied']['saturation_delta'] = 1
    for name in ('midpoint-source', 'midpoint-global'):
        fixed[name]['age'] = 150
    return [fixed[name] for name in order]+[row for row in rows if row['case'] == 'kdf-burst']+[fixed['capacity-recovered']]


class ReceiptTest(unittest.TestCase):
    def test_complete(self):
        self.assertEqual(validate(fixture()), fixture())

    def test_corrupt_observations_fail(self):
        changes = [('nat-forward', 'successes', 19), ('nat-reverse', 'accounts', 19),
                   ('source-exhausted', 'kdf', 1), ('global-exhausted', 'cookie', True),
                   ('global-burst', 'admitted', 9), ('source-store-full', 'active', 9999),
                   ('protected-source-kept', 'saturation_delta', 1),
                   ('capacity-recovered-source', 'age', 1), ('account-recovered', 'age', 1),
                   ('account-failures', 'kdf', 7), ('untrusted-spoof', 'admitted', 33),
                   ('caddy-spoof', 'statuses', [400]*3), ('trusted-boundary', 'fresh', 429),
                   ('malformed-fallback', 'denied', 0), ('metrics-finite', 'unsafe_labels', 1),
                   ('kdf-burst', 'set_cookie', True)]
        for name, key, value in changes:
            with self.subTest(case=name, field=key):
                rows = copy.deepcopy(fixture())
                next(row for row in rows if row['case'] == name)[key] = value
                with self.assertRaises(AssertionError):
                    validate(rows)

    def test_omission_duplicate_and_reorder_fail(self):
        rows = fixture()
        for candidate in (rows[:-1], rows+[rows[0]], list(reversed(rows))):
            with self.assertRaises(AssertionError):
                validate(candidate)


class MetricLabelsTest(unittest.TestCase):
    def test_only_explicit_finite_values(self):
        rows = []
        with patch('tools.qa.nat20_admission.measure.metrics', return_value=[
                ('voice_platform_rate_limit_sources_active{operation="login_source"}', 32),
                ('voice_platform_auth_kdf_work_seconds_bucket{le="+Inf"}', 20)]):
            finite(rows)
        self.assertEqual(rows, [dict(case='metrics-finite', series=2, unsafe_labels=0)])

    def test_identifiers_cannot_hide_in_allowed_label_names(self):
        for label in ('operation="192.0.2.1"', 'operation="qa_admin"',
                      'outcome="synthetic_user"', 'login="qa_admin"', 'le="192.0.2.1"'):
            with self.subTest(label=label), patch('tools.qa.nat20_admission.measure.metrics',
                                                 return_value=[('voice_platform_login_total{'+label+'}', 1)]):
                with self.assertRaises(AssertionError):
                    finite([])
