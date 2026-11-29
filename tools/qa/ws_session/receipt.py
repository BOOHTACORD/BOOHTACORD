"""One complete, ordered protocol matrix; failures cannot become empty success."""
from .measure import require

POLICY = dict(deployment=500, account=5, per_session=2, lookup_seconds=5, revoke_budget_seconds=10)

ORDER = ['session-race', 'session-release-reconnect', 'account-race', 'account-abort-reconnect',
         'failed-upgrades-clean', 'ramp-1', 'ramp-10', 'ramp-100', 'global-race',
         'global-release-reconnect', 'quota-baseline', 'healthy-beyond-lookup', 'locked-preupgrade',
         'lock-recovered', 'paused-database', 'database-recovered', 'session-revoked', 'fault-baseline',
         'roster-real-peer', 'sfu-unavailable', 'sfu-recovered', 'final-baseline']


def validate(rows):
    require([row['case'] for row in rows] == ORDER)
    for row in rows:
        case = row['case']
        if case in ('session-race', 'account-race'):
            count, denied = (2, 18) if case == 'session-race' else (5, 8)
            require(row['accepted'] == row['active'] == count and row['denied'] == denied)
        elif case in ('session-release-reconnect', 'account-abort-reconnect', 'global-release-reconnect'):
            expected = {'session-release-reconnect': 2, 'account-abort-reconnect': 5,
                        'global-release-reconnect': 500}[case]
            require(row['active'] == expected)
        elif case == 'failed-upgrades-clean':
            require(row['malformed'] == 20 and row['foreign'] == row['invalid'] == 10 and row['active'] == 5)
        elif case.startswith('ramp-'):
            require(row['active'] == int(case.removeprefix('ramp-')))
        elif case == 'global-race':
            require(row['preloaded'] == 490 and row['accepted'] == 10 and row['denied'] == 21)
            require(row['active'] == 500 and row['hold_seconds'] >= 10)
            require(row['resources']['database_connections'] < 64)
        elif case == 'quota-baseline':
            require(row['active'] == 0 and row['accepted'] == 626 and row['rejected'] == 47 and row['cpu_seconds'] >= 0)
        elif case == 'healthy-beyond-lookup':
            require(row['seconds'] >= 6 and row['active'] == 1)
        elif case in ('locked-preupgrade', 'paused-database'):
            require(row['status'] == 503 and row['retry'] == 1 and row['cookie'] is False)
            require(row['code'] == 'REALTIME_UNAVAILABLE' and 4.5 <= row['seconds'] < 7 and row['active'] == 0)
            if case == 'paused-database':
                require(row['close_code'] == 1013)
        elif case in ('lock-recovered', 'database-recovered'):
            require(row['active'] == 1)
        elif case == 'session-revoked':
            require(row['close_code'] == 1008 and 0 < row['seconds'] < 10)
            require(row['redial'] == 401 and row['cookie'] is False and row['sibling_active'] == 1)
        elif case in ('fault-baseline', 'final-baseline'):
            require(row['active'] == 0)
            if case == 'final-baseline':
                require(row['metric_series'] > 0)
        elif case == 'roster-real-peer':
            require(row['participants'] == row['active'] == 1)
        elif case == 'sfu-unavailable':
            require(row['http_status'] == 503 and row['unavailable'] is True and row['false_empty'] == 0)
        elif case == 'sfu-recovered':
            require(row['http_status'] == 200 and row['participants'] == 1)
        if 'resources' in row:
            require(row['resources']['rss_bytes'] < 700*1024*1024 and row['resources']['fds'] < 1400)
            require(row['resources']['goroutines'] < 6000)
    return rows
