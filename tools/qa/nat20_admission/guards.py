"""Counterexamples: account isolation and trust-boundary spoofing over real HTTP."""
import time
from .client import Client, address, logical
from .measure import denied, kdf_count, require, safe, success, until


def accounts(stack, rows):
    stack.restart()
    started, before, sessions = time.monotonic(), kdf_count(), stack.session_count()
    statuses = []
    for index in range(8):
        value = safe(logical(1+index).login('QA_MEMBER_01' if index % 2 else 'qa_member_01',
                                          'synthetic-wrong-password'), 401)
        require(value['body']['error']['code'] == 'UNAUTHENTICATED')
        statuses.append(value['status'])
    require(kdf_count()-before == 8 and stack.session_count() == sessions)
    rows.append(dict(case='account-failures', statuses=statuses, kdf=8, cookies=0))
    client = logical(100)
    operation = lambda: client.login('qa_member_01', stack.password)
    denied(rows, 'account-denied', client, operation=operation)
    first_retry = rows[-1]['retry']
    # A different account using the same source remains available.
    neighbor_before = kdf_count()
    value = client.login('qa_member_02', stack.password)
    require(value['status'] == 204 and bool(value['headers'].get('Set-Cookie')))
    require(client.request('GET', '/api/v1/me')['status'] == 200)
    require(kdf_count()-neighbor_before == stack.session_count()-sessions == 1)
    rows.append(dict(case='account-neighbor', status=204, kdf=1, sessions=1, cookie=True))
    before, sessions = kdf_count(), stack.session_count()
    values = [safe(logical(200+index).login('qa_absent_'+str(index), 'synthetic-wrong-password'), 401)
              for index in range(20)]
    require(kdf_count()-before == 20 and stack.session_count() == sessions)
    rows.append(dict(case='account-churn', statuses=[v['status'] for v in values], kdf=20, sessions=0))
    require(time.monotonic()-started < 29)
    until(started+2)
    denied(rows, 'account-kept', client, operation=operation)
    require(rows[-1]['retry'] < first_retry)
    until(started+31)
    before, sessions = kdf_count(), stack.session_count()
    result = operation()
    require(result['status'] == 204 and bool(result['headers'].get('Set-Cookie')))
    require(client.request('GET', '/api/v1/me')['status'] == 200)
    require(kdf_count()-before == stack.session_count()-sessions == 1)
    rows.append(dict(case='account-recovered', status=204, kdf=1, sessions=1,
                     cookie=True, age=time.monotonic()-started))


def proxies(stack, rows):
    stack.trust(False)
    before = kdf_count()
    for index in range(32):
        safe(Client(direct=True, fields=(address(index+1), address(index+100))).malformed(), 400)
    for fields in ((address(500),), (address(500), address(501))):
        safe(Client(direct=True, fields=fields).malformed(), 429)
    rows.append(dict(case='untrusted-spoof', admitted=32, denied=2, kdf=kdf_count()-before))
    values = [safe(Client(fields=(address(600+index),)).malformed(), 429) for index in range(3)]
    rows.append(dict(case='caddy-spoof', statuses=[v['status'] for v in values], kdf=kdf_count()-before))
    stack.trust(True)
    before = kdf_count()
    boundary = address(700)
    for _ in range(32):
        safe(Client(direct=True, fields=(boundary,)).malformed(), 400)
    for fields in ((address(701), boundary+','+stack.gateway),
                   (address(702)+','+boundary+','+stack.gateway,),
                   ('malformed-prefix', boundary)):
        safe(Client(direct=True, fields=fields).malformed(), 429)
    fresh = safe(logical(704).malformed(), 400)
    rows.append(dict(case='trusted-boundary', admitted=32, denied=3, fresh=fresh['status'], kdf=kdf_count()-before))
    for _ in range(32):
        safe(Client(direct=True, fields=('malformed',)).malformed(), 400)
    for fields in (('still-malformed',), (address(901)+','+' '*4096+stack.gateway,),
                   (','.join([address(902)]+[stack.gateway]*32),)):
        safe(Client(direct=True, fields=fields).malformed(), 429)
    rows.append(dict(case='malformed-fallback', admitted=32, denied=3, kdf=kdf_count()-before))
    require(kdf_count() == before)
