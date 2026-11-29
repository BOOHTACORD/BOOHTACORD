"""Finite localhost HTTP operations; no credentials, bodies or cookies are logged."""
import http.cookiejar
import json
import ssl
import time
import urllib.error
import urllib.request

ORIGIN = 'https://localhost:4810'


class Client:
    def __init__(self):
        self.cookies = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPSHandler(context=ssl._create_unverified_context()),
            urllib.request.HTTPCookieProcessor(self.cookies))

    def request(self, method, path, body=None, origin=ORIGIN):
        if not path.startswith('/api/v1/') or '://' in path:
            raise ValueError('Only owned API routes are allowed')
        headers = {'Content-Type': 'application/json', 'Origin': origin}
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(ORIGIN+path, data=data, headers=headers, method=method)
        started = time.monotonic()
        try:
            response = self.opener.open(request, timeout=10)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            raw = response.read(65537)
            if len(raw) > 65536:
                raise ValueError('Unexpected response size')
            return {'status': response.status, 'headers': response.headers,
                    'body': json.loads(raw) if raw else None,
                    'milliseconds': round((time.monotonic()-started)*1000, 3)}

    def login(self, login, password):
        return self.request('POST', '/api/v1/auth/login', {'login': login, 'password': password})


def kdf_count():
    with urllib.request.urlopen('http://127.0.0.1:4820/metrics', timeout=10) as response:
        rows = response.read(2_000_001)
    if len(rows) > 2_000_000:
        raise ValueError('Unexpected private metric size')
    prefix = b'voice_platform_auth_kdf_work_seconds_count '
    values = [float(row[len(prefix):]) for row in rows.splitlines() if row.startswith(prefix)]
    if len(values) != 1:
        raise ValueError('KDF observation missing')
    return values[0]
