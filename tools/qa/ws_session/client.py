"""Only owned localhost HTTP and a stdin-driven native WebSocket client."""
import http.client
from http.cookies import SimpleCookie
import json
import selectors
import ssl
import subprocess


class Client:
    def __init__(self, cookie=''):
        self.cookie = cookie

    def request(self, method, path, body=None, origin='https://localhost:4810'):
        if not path.startswith('/api/v1/') or '://' in path:
            raise ValueError('Only owned API paths are allowed')
        connection = http.client.HTTPSConnection('localhost', 4810, timeout=9,
                                                context=ssl._create_unverified_context())
        data = json.dumps(body).encode() if body is not None else None
        headers = {'Origin': origin, 'Content-Type': 'application/json', 'Cookie': self.cookie}
        try:
            connection.request(method, path, data, headers)
            response = connection.getresponse()
            raw = response.read(1_000_001)
            assert len(raw) <= 1_000_000
            if response.headers.get('Set-Cookie'):
                parsed = SimpleCookie(response.headers['Set-Cookie'])
                item = next(iter(parsed.values()))
                assert item['secure'] and item['httponly'] and item['samesite'].lower() == 'lax'
                self.cookie = item.key+'='+item.value
            structured = 'application/json' in response.headers.get('Content-Type', '')
            return {'status': response.status, 'headers': response.headers,
                    'body': json.loads(raw) if raw and structured else None}
        finally:
            connection.close()


class Driver:
    def __init__(self, root, work):
        directory = root/'tools/qa/ws_session/socket_driver'
        files = sorted(str(path) for path in directory.glob('*.go') if not path.name.endswith('_test.go'))
        self.binary = work/'socket-driver'
        subprocess.run(['go', 'build', '-o', str(self.binary), *files], cwd=root/'backend', check=True)
        self.process = subprocess.Popen([str(self.binary)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                        stderr=subprocess.DEVNULL, text=True, bufsize=1)

    def ask(self, op, **values):
        self.process.stdin.write(json.dumps(dict(op=op, **values))+'\n')
        self.process.stdin.flush()
        with selectors.DefaultSelector() as selector:
            selector.register(self.process.stdout, selectors.EVENT_READ)
            if not selector.select(120):
                raise TimeoutError('Owned socket driver did not reply')
        value = json.loads(self.process.stdout.readline())
        if isinstance(value, dict) and 'error' in value:
            raise AssertionError('Owned socket driver rejected command')
        return value

    def close(self):
        if self.process.poll() is None:
            self.process.stdin.write('{"op":"exit"}\n')
            self.process.stdin.flush()
            try:
                self.process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=5)
        self.process.stdin.close()
        self.process.stdout.close()
