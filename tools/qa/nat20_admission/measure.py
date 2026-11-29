"""Finite aggregate observations and real private metric snapshots."""
import re
import time
import urllib.request
from tools.qa.login_privacy.client import kdf_count

LABELS = {
    'operation': {'registration', 'login_source', 'login_deployment', 'password_reset',
                  'upload_source', 'upload_account', 'upload_deployment', 'telemetry'},
    'decision': {'admitted', 'limited', 'saturated', 'cancelled'},
    'outcome': {'success', 'invalid', 'blocked', 'infrastructure', 'cancelled',
                'not_started', 'charged', 'released'},
}


def require(value):
    if not value:
        raise AssertionError('NAT admission acceptance differs')


def metric(name, operation=None):
    rows = metrics()
    key = name+('{operation="'+operation+'"}' if operation else '')
    found = [value for label, value in rows if label == key]
    require(len(found) == 1)
    return found[0]


def metrics():
    with urllib.request.urlopen('http://127.0.0.1:4820/metrics', timeout=10) as response:
        raw = response.read(2_000_001)
    require(len(raw) <= 2_000_000)
    prefixes = ('voice_platform_rate_limit_', 'voice_platform_login_', 'voice_platform_auth_kdf_')
    return [(line.split()[0], float(line.split()[1])) for line in raw.decode().splitlines()
            if line.startswith(prefixes)]


def safe(value, status):
    require(value['status'] == status and value['headers'].get('Cache-Control') == 'no-store')
    require(not value['headers'].get('Set-Cookie'))
    if status == 429:
        require(value['body']['error']['code'] == 'RATE_LIMITED')
        require(bool(value['body']['error']['request_id']))
        require(1 <= int(value['headers'].get('Retry-After', '0')) <= 300)
    return value


def denied(rows, name, client, *, age=None, operation=None):
    before = kdf_count()
    result = safe(operation() if operation else client.malformed(), 429)
    row = dict(case=name, status=429, retry=int(result['headers']['Retry-After']),
               cookie=False, kdf=kdf_count()-before, cache='no-store')
    if age is not None:
        row['age'] = age
    rows.append(row)
    require(row['kdf'] == 0)


def success(stack, rows, name, client, *, age=None):
    sessions, kdf = stack.session_count(), kdf_count()
    result = client.login('qa_admin', stack.password)
    require(result['status'] == 204 and bool(result['headers'].get('Set-Cookie')))
    require(result['headers'].get('Cache-Control') == 'no-store')
    require(client.request('GET', '/api/v1/me')['status'] == 200)
    row = dict(case=name, status=204, kdf=kdf_count()-kdf, sessions=stack.session_count()-sessions, cookie=True)
    if age is not None:
        row['age'] = age
    rows.append(row)
    require(row['kdf'] == row['sessions'] == 1)


def finite(rows):
    values = metrics()
    for key, _ in values:
        labels = re.findall(r'(\w+)="([^"]*)"', key)
        for name, value in labels:
            if name == 'le':
                require(value == '+Inf' or re.fullmatch(r'\d+(\.\d+)?([eE][+-]?\d+)?', value))
            else:
                require(name in LABELS and value in LABELS[name])
    rows.append(dict(case='metrics-finite', series=len(values), unsafe_labels=0))


def until(deadline):
    while time.monotonic() < deadline:
        time.sleep(max(0, min(1, deadline-time.monotonic())))
