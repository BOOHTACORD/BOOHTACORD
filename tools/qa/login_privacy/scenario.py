"""Real rejected credentials and production-budget retry acceptance."""
import hashlib
import json
import time
from .client import Client, kdf_count

GENERIC = {'code': 'UNAUTHENTICATED', 'message': 'Неверный логин или пароль'}


def require(value):
    if not value:
        raise AssertionError('Login privacy acceptance differs')


def setup(stack):
    admin = Client()
    require(admin.login('qa_admin', stack.password)['status'] == 204)
    for name in ('qa_active', 'qa_blocked'):
        require(Client().request('POST', '/api/v1/auth/register',
                                {'login': name, 'password': stack.password})['status'] == 201)
    member = Client()
    require(member.login('qa_blocked', stack.password)['status'] == 204)
    account = member.request('GET', '/api/v1/auth/session')['body']['account_id']
    require(admin.request('PATCH', '/api/v1/admin/accounts/'+account,
                          {'role': 'MEMBER', 'blocked': True})['status'] == 200)
    require(member.request('GET', '/api/v1/me')['status'] == 401)


def observe(client, name, login, password, rows):
    before = kdf_count()
    value = client.login(login, password)
    delta = kdf_count()-before
    error = dict((value['body'] or {}).get('error', {}))
    request_id = error.pop('request_id', None)
    signature = {'status': value['status'], 'error': error,
                 'content_type': value['headers'].get('Content-Type'),
                 'cache_control': value['headers'].get('Cache-Control')}
    rows.append({'case': name, 'status': value['status'], 'kdf_work': delta,
                 'cache_control': signature['cache_control'],
                 'set_cookie': bool(value['headers'].get('Set-Cookie')),
                 'retry_after': value['headers'].get('Retry-After'),
                 'milliseconds': value['milliseconds'],
                 'signature_sha256': hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest()})
    return value, error, request_id, delta


def negative(value, error, request_id, delta):
    require(value['status'] == 401 and error == GENERIC and bool(request_id))
    require(value['headers'].get('Content-Type') == 'application/json; charset=utf-8')
    require(value['headers'].get('Cache-Control') == 'no-store')
    require(not value['headers'].get('Set-Cookie') and not value['headers'].get('Retry-After'))
    require(delta == 1)


def run(stack, rows):
    setup(stack)
    sessions = stack.session_count()
    client = Client()
    variants = [('unknown', 'qa_absent', stack.password),
                ('wrong', 'qa_active', 'synthetic-wrong-password'),
                ('blocked-wrong', 'qa_blocked', 'synthetic-wrong-password'),
                ('blocked-correct', 'qa_blocked', stack.password)]
    observed = [observe(client, *case, rows) for case in variants]
    for value in observed:
        negative(*value)
    require(len({row['signature_sha256'] for row in rows}) == 1)
    # Each independent family starts with a new process; no restart within a window.
    for name, login, password in (variants[0], variants[1], variants[3]):
        stack.restart()
        for index in range(8):
            candidate = login.upper() if index % 2 else login
            negative(*observe(Client(), name+f'-admitted-{index+1}', candidate, password, rows))
        denied, _, _, delta = observe(Client(), name+'-denied', login, password, rows)
        retry = int(denied['headers'].get('Retry-After', '0'))
        require(denied['status'] == 429 and 1 <= retry <= 30 and delta == 0)
        require(not denied['headers'].get('Set-Cookie') and denied['headers'].get('Cache-Control') == 'no-store')
        time.sleep(1.1)
        again, _, _, delta = observe(Client(), name+'-still-denied', login, password, rows)
        remaining = int(again['headers'].get('Retry-After', '0'))
        require(again['status'] == 429 and 0 < remaining < retry and delta == 0)
        time.sleep(remaining+.15)
        negative(*observe(Client(), name+'-recovered', login, password, rows))
    stack.restart()
    require(stack.session_count() == sessions)
    rejected = Client().request('POST', '/api/v1/auth/login',
                                {'login': 'qa_active', 'password': stack.password}, origin='https://evil.invalid')
    require(rejected['status'] == 403 and not rejected['headers'].get('Set-Cookie'))
    rows.append({'case': 'foreign-origin', 'status': rejected['status'], 'set_cookie': False})
    active = Client()
    success = active.login('qa_active', stack.password)
    require(success['status'] == 204 and len(active.cookies) == 1)
    require(success['headers'].get('Cache-Control') == 'no-store')
    require(active.request('GET', '/api/v1/me')['status'] == 200)
    require(stack.session_count() == sessions+1)
    rows.append({'case': 'active-success', 'status': success['status'],
                 'authenticated': True, 'sessions_created': 1, 'cache_control': 'no-store'})
