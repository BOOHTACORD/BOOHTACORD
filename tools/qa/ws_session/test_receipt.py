"""Protocol admission/fault evidence must reject omissions and unsafe success."""
import copy
import unittest
from .receipt import validate


def fixture():
    resources = dict(rss_bytes=150000000, fds=550, goroutines=1200, database_connections=20)
    rows = [dict(case='session-race', accepted=2, denied=18, active=2),
            dict(case='session-release-reconnect', active=2),
            dict(case='account-race', accepted=5, denied=8, active=5),
            dict(case='account-abort-reconnect', active=5),
            dict(case='failed-upgrades-clean', malformed=20, foreign=10, invalid=10, active=5)]
    for count in (1, 10, 100):
        rows.append(dict(case='ramp-'+str(count), active=count, resources=resources))
    rows += [dict(case='global-race', preloaded=490, accepted=10, denied=21, active=500,
                  hold_seconds=10, resources=resources),
             dict(case='global-release-reconnect', active=500),
             dict(case='quota-baseline', active=0, accepted=626, rejected=47, cpu_seconds=8),
             dict(case='healthy-beyond-lookup', seconds=6, active=1),
             dict(case='locked-preupgrade', status=503, retry=1, cookie=False,
                  code='REALTIME_UNAVAILABLE', seconds=5, active=0),
             dict(case='lock-recovered', active=1),
             dict(case='paused-database', status=503, retry=1, cookie=False,
                  code='REALTIME_UNAVAILABLE', seconds=5, close_code=1013, active=0),
             dict(case='database-recovered', active=1),
             dict(case='session-revoked', close_code=1008, seconds=2, redial=401, cookie=False, sibling_active=1),
             dict(case='fault-baseline', active=0),
             dict(case='roster-real-peer', participants=1, active=1),
             dict(case='sfu-unavailable', http_status=503, unavailable=True, false_empty=0),
             dict(case='sfu-recovered', http_status=200, participants=1),
             dict(case='final-baseline', active=0, metric_series=80)]
    return rows


class ReceiptTests(unittest.TestCase):
    def test_exact_complete_matrix(self):
        self.assertEqual(validate(fixture()), fixture())

    def test_missing_reordered_or_duplicate_cases_fail(self):
        rows = fixture()
        for candidate in (rows[:-1], rows+[rows[0]], list(reversed(rows))):
            with self.assertRaises(AssertionError):
                validate(candidate)

    def test_unsafe_observations_fail(self):
        changes = [('session-race','accepted',3), ('account-race','denied',7),
                   ('global-race','active',499), ('global-race','hold_seconds',0),
                   ('quota-baseline','rejected',46), ('healthy-beyond-lookup','seconds',1),
                   ('locked-preupgrade','status',500), ('locked-preupgrade','cookie',True),
                   ('paused-database','close_code',1008), ('session-revoked','redial',101),
                   ('session-revoked','seconds',11), ('session-revoked','sibling_active',0),
                   ('sfu-unavailable','false_empty',1), ('sfu-recovered','participants',0),
                   ('final-baseline','active',1)]
        for name, key, value in changes:
            with self.subTest(case=name, field=key):
                rows = copy.deepcopy(fixture())
                next(row for row in rows if row['case'] == name)[key] = value
                with self.assertRaises(AssertionError):
                    validate(rows)
