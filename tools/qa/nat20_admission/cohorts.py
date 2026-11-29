"""Two real NAT cohorts, then atomic source/deployment overflow counterexamples."""
import concurrent.futures
import time
from .client import Client, logical
from .measure import denied, kdf_count, require, safe


def run(stack, rows):
    identities = dict(line.split('|') for line in stack.sql(
        "SELECT login||'|'||id FROM users WHERE login='qa_admin' OR login LIKE 'qa_member_%'").splitlines())
    all_cookies = set()
    started = time.monotonic()
    clients = [Client(), logical(1)]
    for name, client, accounts in [('nat-forward', clients[0], stack.accounts),
                                   ('nat-reverse', clients[1], list(reversed(stack.accounts)))]:
        before, sessions, accounts_seen, cookies = kdf_count(), stack.session_count(), set(), set()
        for account in accounts:
            result = client.login(account, stack.password)
            require(result['status'] == 204 and result['headers'].get('Cache-Control') == 'no-store')
            current = client.request('GET', '/api/v1/auth/session')
            require(current['status'] == 200 and current['body']['account_id'] == identities[account])
            accounts_seen.add(current['body']['account_id'])
            require(client.cookie not in all_cookies)
            cookies.add(client.cookie)
            all_cookies.add(client.cookie)
        row = dict(case=name, successes=20, accounts=len(accounts_seen), cookies=len(cookies),
                   sessions=stack.session_count()-sessions, kdf=kdf_count()-before)
        require(row['accounts'] == row['cookies'] == row['sessions'] == row['kdf'] == 20)
        rows.append(row)
    before, sessions = kdf_count(), stack.session_count()
    for _ in range(12):
        safe(clients[0].malformed(), 400)
    denied(rows, 'source-exhausted', clients[0])
    # Forty successes plus twelve malformed admissions. A source denial must
    # not consume deployment quota; fill to192 then race16 for the last8 slots.
    for index in range(140):
        safe(logical(100+index).malformed(), 400)
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as executor:
        values = list(executor.map(lambda index: logical(1000+index).malformed(), range(16)))
    for value in values:
        safe(value, value['status'])
    admitted = sum(value['status'] == 400 for value in values)
    denied_count = sum(value['status'] == 429 for value in values)
    require(admitted == denied_count == 8)
    require(kdf_count() == before and stack.session_count() == sessions)
    rows.append(dict(case='global-burst', admitted=admitted, denied=denied_count, kdf=0, sessions=0))
    denied(rows, 'global-exhausted', logical(2000))
    return started, clients
