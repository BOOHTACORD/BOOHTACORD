"""Real TLS cancellation and stalled-body connections, never a mocked transport."""
import http.client
import json
import socket
import ssl
import time
from .observe import require


def connection(stack, complete=True, malformed=False, foreign_origin=False):
    sock = ssl._create_unverified_context().wrap_socket(socket.create_connection(('localhost', 4810), timeout=10),
                                                       server_hostname='localhost')
    raw = json.dumps({'login': 'qa_admin', 'password': stack.password}).encode()
    origin = b'https://evil.invalid' if foreign_origin else b'https://localhost:4810'
    headers = (b'POST /api/v1/auth/login HTTP/1.1\r\nHost: localhost:4810\r\n'
               b'Origin: '+origin+b'\r\nContent-Type: application/json\r\n'
               b'Connection: keep-alive\r\nContent-Length: '+str(len(raw)).encode()+b'\r\n\r\n')
    sock.sendall(headers+(raw if complete else b']' if malformed else raw[:1]))
    return sock


def cancel_waiter(stack, table):
    sock = connection(stack)
    try:
        deadline = time.monotonic()+3
        while stack.waiting(table) == 0 and time.monotonic() < deadline:
            time.sleep(.05)
        require(stack.waiting(table) == 1)
    finally:
        sock.close()
    deadline = time.monotonic()+2
    while stack.waiting(table) and time.monotonic() < deadline:
        time.sleep(.05)
    require(stack.waiting(table) == 0)


def slow_body(stack, malformed=False, foreign_origin=False):
    started = time.monotonic()
    sock = connection(stack, complete=False, malformed=malformed, foreign_origin=foreign_origin)
    try:
        response = http.client.HTTPResponse(sock)
        response.begin()
        require(response.will_close)
        raw = response.read(65537)
        require(len(raw) <= 65536)
        return {'status': response.status, 'headers': response.headers,
                'body': json.loads(raw), 'milliseconds': round((time.monotonic()-started)*1000, 3)}
    finally:
        sock.close()
