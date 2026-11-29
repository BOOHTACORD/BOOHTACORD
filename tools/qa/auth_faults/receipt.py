"""Finite fault acceptance; incomplete or weakened observations fail closed."""
from .observe import require


def validate(rows):
    names = ['healthy-login']+['kdf-burst']*12+['capacity-recovered']
    for table in ('maintenance_admission', 'users', 'sessions'):
        names += ['locked-'+table, 'recovered-'+table]
    names += ['paused-database', 'recovered-database', 'cancelled-users', 'recovered-cancel-users',
              'cancelled-sessions', 'recovered-cancel-sessions', 'slow-body', 'recovered-slow-body',
              'malformed-body', 'recovered-malformed-body', 'foreign-origin', 'recovered-foreign-origin']
    require([row['case'] for row in rows] == names)
    burst = rows[1:13]
    busy = sum(row['status'] == 503 for row in burst)
    require(0 < busy < 12)
    require(rows[12]['capacity_rejections'] == busy and rows[12]['kdf_work'] == 12-busy)
    require(rows[12]['active'] == rows[12]['waiting'] == 0 and rows[12]['capacity'] == 4)
    for row in rows:
        name = row['case']
        if name.startswith('cancelled-'):
            require(row['status'] == 'CLIENT_CLOSED' and row['waiters_after_cancel'] == row['session_delta'] == 0)
            require(row['kdf_work'] == (1 if name.endswith('sessions') else 0))
            continue
        require(row['cache_control'] == 'no-store' and 0 < row['milliseconds'] < 7000)
        if name == 'healthy-login' or name == 'capacity-recovered' or name.startswith('recovered-'):
            require(row['status'] == 204 and row['set_cookie'] is True and row['session_delta'] == 1)
        elif name == 'kdf-burst' and row['status'] == 401:
            require(row['error_code'] == 'UNAUTHENTICATED' and not row['set_cookie'] and row['retry_after'] is None)
        elif name in ('malformed-body', 'foreign-origin'):
            require(row['status'] == (400 if name == 'malformed-body' else 403))
            require(row['error_code'] == ('VALIDATION_FAILED' if name == 'malformed-body' else 'FORBIDDEN'))
            require(row['retry_after'] is None and row['set_cookie'] is False and row['milliseconds'] < 5000)
            require(row['kdf_work'] == row['session_delta'] == 0)
        else:
            require(row['status'] == 503 and row['retry_after'] == '1' and row['set_cookie'] is False)
            code = 'AUTH_BUSY' if name == 'kdf-burst' else (
                'MAINTENANCE_UNAVAILABLE' if name in ('locked-maintenance_admission', 'paused-database') else 'AUTH_UNAVAILABLE')
            require(row['error_code'] == code)
            if name != 'kdf-burst':
                require(4500 <= row['milliseconds'] and row['session_delta'] == 0)
                require(row['kdf_work'] == (1 if name == 'locked-sessions' else 0))
    return rows
