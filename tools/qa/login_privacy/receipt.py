"""Reject incomplete runtime matrices before marking or exporting acceptance."""
from .scenario import require


def validate(rows):
    names = ['unknown', 'wrong', 'blocked-wrong', 'blocked-correct']
    for family in ('unknown', 'wrong', 'blocked-correct'):
        names += [family+f'-admitted-{index}' for index in range(1, 9)]
        names += [family+'-denied', family+'-still-denied', family+'-recovered']
    names += ['foreign-origin', 'active-success']
    require([row['case'] for row in rows] == names)
    signatures = set()
    for row in rows[:-2]:
        limited = row['case'].endswith('-denied')
        require(row['status'] == (429 if limited else 401))
        require(row['kdf_work'] == (0 if limited else 1) and row['set_cookie'] is False)
        require(row['cache_control'] == 'no-store' and 0 < row['milliseconds'] < 10_000)
        if limited:
            require(1 <= int(row['retry_after']) <= 30)
        else:
            require(row['retry_after'] is None)
            signatures.add(row['signature_sha256'])
    require(len(signatures) == 1)
    for family in ('unknown', 'wrong', 'blocked-correct'):
        by_name = {row['case']: row for row in rows}
        require(int(by_name[family+'-still-denied']['retry_after']) < int(by_name[family+'-denied']['retry_after']))
    require(rows[-2] == {'case': 'foreign-origin', 'status': 403, 'set_cookie': False})
    require(rows[-1] == {'case': 'active-success', 'status': 204, 'authenticated': True,
                         'sessions_created': 1, 'cache_control': 'no-store'})
    return rows
