"""Finite real localhost transport; raw credentials/cookies never leave memory."""
import http.client
from http.cookies import SimpleCookie
import ipaddress
import json
import ssl
import time


def address(index):
    return str(ipaddress.IPv4Address(int(ipaddress.IPv4Address('198.18.0.0'))+index))


class Client:
    def __init__(self, *, direct=False, fields=()):
        self.direct, self.fields, self.cookie = direct, fields, ''

    def request(self, method, path, body=None):
        if not path.startswith('/api/v1/') or '://' in path:
            raise ValueError('Only owned API operations are permitted')
        connection = (http.client.HTTPConnection('127.0.0.1', 4820, timeout=10) if self.direct else
                      http.client.HTTPSConnection('localhost', 4810, timeout=10,
                                                  context=ssl._create_unverified_context()))
        raw = json.dumps(body).encode() if body is not None else b']'
        started = time.monotonic()
        try:
            connection.putrequest(method, path)
            connection.putheader('Origin', 'https://localhost:4810')
            connection.putheader('Content-Type', 'application/json')
            connection.putheader('Content-Length', str(len(raw)) if method == 'POST' else '0')
            for field in self.fields:
                connection.putheader('X-Forwarded-For', field)
            if self.cookie:
                connection.putheader('Cookie', self.cookie)
            connection.endheaders(raw if method == 'POST' else None)
            response = connection.getresponse()
            data = response.read(65537)
            if len(data) > 65536:
                raise ValueError('Unexpected response size')
            cookie = response.headers.get('Set-Cookie')
            if cookie:
                parsed = SimpleCookie(cookie)
                assert len(parsed) == 1
                item = next(iter(parsed.values()))
                assert item['secure'] and item['httponly'] and item['samesite'].lower() == 'lax'
                self.cookie = item.key+'='+item.value
            return {'status': response.status, 'headers': response.headers,
                    'body': json.loads(data) if data else None,
                    'milliseconds': (time.monotonic()-started)*1000}
        finally:
            connection.close()

    def login(self, login, password):
        return self.request('POST', '/api/v1/auth/login', {'login': login, 'password': password})

    def malformed(self):
        return self.request('POST', '/api/v1/auth/login')


def logical(index):
    return Client(direct=True, fields=(address(index),))
