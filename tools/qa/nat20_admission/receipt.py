"""Complete finite contract; availability without abuse protection never passes."""
from .measure import require

ORDER = ['nat-forward', 'nat-reverse', 'source-exhausted', 'global-burst', 'global-exhausted',
         'source-store-full', 'protected-source-kept', 'existing-source-kept', 'fresh-source-denied',
         'midpoint-source', 'midpoint-global', 'source-recovered', 'global-recovered',
         'capacity-recovered-source', 'account-failures', 'account-denied', 'account-neighbor',
         'account-churn', 'account-kept', 'account-recovered', 'untrusted-spoof', 'caddy-spoof',
         'trusted-boundary', 'malformed-fallback', 'metrics-finite', 'healthy-login']
ORDER += ['kdf-burst']*12+['capacity-recovered']


def validate(rows):
    require([row['case'] for row in rows] == ORDER)
    by_name = {row['case']: row for row in rows}
    for row in rows:
        name = row['case']
        if name in ('nat-forward', 'nat-reverse'):
            require(all(row[key] == 20 for key in ('successes', 'accounts', 'cookies', 'sessions', 'kdf')))
        elif name in ('source-exhausted', 'global-exhausted', 'fresh-source-denied',
                      'midpoint-source', 'midpoint-global', 'account-denied', 'account-kept'):
            require(row['status'] == 429 and not row['cookie'] and row['kdf'] == 0 and row['cache'] == 'no-store')
            require(0 < row['retry'] <= (30 if name.startswith('account') else 300))
            if name.startswith('midpoint'):
                require(149 <= row['age'] < 290 and row['retry'] <= 151)
            if name == 'fresh-source-denied':
                require(row['saturation_delta'] == 1)
        elif name == 'global-burst':
            require(row['admitted'] == row['denied'] == 8 and row['sessions'] == row['kdf'] == 0)
        elif name == 'source-store-full':
            require(row['active'] == row['capacity'] == 10000)
        elif name in ('protected-source-kept', 'existing-source-kept'):
            require(row['status'] == 429 and row['saturation_delta'] == 0)
        elif name in ('source-recovered', 'account-neighbor', 'account-recovered'):
            require(row['status'] == 204 and row['cookie'] is True and row['kdf'] == row['sessions'] == 1)
            if name == 'account-recovered':
                require(row['age'] >= 30)
        elif name in ('global-recovered', 'capacity-recovered-source'):
            require(row['status'] == 400 and row['kdf'] == 0)
            if name == 'capacity-recovered-source':
                require(row['age'] >= 300 and row['saturated_delta'] == 0)
        elif name in ('account-failures', 'account-churn'):
            count = 8 if name == 'account-failures' else 20
            require(row['statuses'] == [401]*count and row['kdf'] == count)
            require(row['cookies' if name == 'account-failures' else 'sessions'] == 0)
        elif name in ('untrusted-spoof', 'trusted-boundary', 'malformed-fallback'):
            require(row['admitted'] == 32 and row['denied'] == (2 if name == 'untrusted-spoof' else 3))
            require(row['kdf'] == 0 and (name != 'trusted-boundary' or row['fresh'] == 400))
        elif name == 'caddy-spoof':
            require(row['statuses'] == [429]*3 and row['kdf'] == 0)
        elif name == 'metrics-finite':
            require(row['series'] > 0 and row['unsafe_labels'] == 0)
        elif name in ('healthy-login', 'capacity-recovered'):
            require(row['status'] == 204 and row['set_cookie'] is True and row['session_delta'] == 1)
        elif name == 'kdf-burst':
            require(row['status'] in (401, 503) and row['set_cookie'] is False)
            require(row['cache_control'] == 'no-store')
            require(row['error_code'] == ('AUTH_BUSY' if row['status'] == 503 else 'UNAUTHENTICATED'))
            require(row['retry_after'] == ('1' if row['status'] == 503 else None))
    require(by_name['account-kept']['retry'] < by_name['account-denied']['retry'])
    burst = [row for row in rows if row['case'] == 'kdf-burst']
    busy = sum(row['status'] == 503 for row in burst)
    require(0 < busy < 12 and burst[-1]['kdf_work'] == 12-busy and burst[-1]['capacity_rejections'] == busy)
    require(burst[-1]['active'] == burst[-1]['waiting'] == 0 and burst[-1]['capacity'] == 4)
    return rows
