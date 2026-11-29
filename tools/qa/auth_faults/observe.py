"""Public finite observations; secret cookie/password bytes stay in memory."""
import urllib.request
from tools.qa.login_privacy.client import kdf_count


def require(value):
    if not value:
        raise AssertionError('Auth fault acceptance differs')


def record(rows, name, value, **extra):
    row = {'case': name, 'status': value['status'], 'milliseconds': value['milliseconds'],
           'error_code': (value['body'] or {}).get('error', {}).get('code'),
           'cache_control': value['headers'].get('Cache-Control'),
           'retry_after': value['headers'].get('Retry-After'),
           'set_cookie': bool(value['headers'].get('Set-Cookie')), **extra}
    rows.append(row)
    return row


def unavailable(value, code):
    require(value['status'] == 503 and value['body']['error']['code'] == code)
    require(set(value['body']) == {'error'} and set(value['body']['error']) == {'code', 'message', 'request_id'})
    require(bool(value['body']['error']['request_id']))
    require(value['headers'].get('Cache-Control') == 'no-store' and value['headers'].get('Retry-After') == '1')
    require(not value['headers'].get('Set-Cookie'))


def cookies(client):
    return tuple((cookie.name, cookie.value) for cookie in client.cookies)


def healthy(stack, client, name, rows):
    before = stack.session_count()
    value = client.login('qa_admin', stack.password)
    require(value['status'] == 204 and stack.session_count() == before+1)
    require(value['headers'].get('Cache-Control') == 'no-store' and bool(value['headers'].get('Set-Cookie')))
    require(client.request('GET', '/api/v1/me')['status'] == 200)
    record(rows, name, value, session_delta=1)


def idle_kdf():
    with urllib.request.urlopen('http://127.0.0.1:4820/metrics', timeout=10) as response:
        raw = response.read(2_000_001)
    require(len(raw) <= 2_000_000)
    values = {}
    for name in ('active', 'waiting', 'capacity', 'rejected_total'):
        prefix = ('voice_platform_auth_kdf_'+name+' ').encode()
        found = [float(line[len(prefix):]) for line in raw.splitlines() if line.startswith(prefix)]
        require(len(found) == 1)
        values[name] = found[0]
    require(values['active'] == values['waiting'] == 0 and values['capacity'] == 4)
    return kdf_count(), values['rejected_total']
