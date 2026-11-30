"""Authenticated loopback outage control restricted to this fixture's API/SFU."""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import re
import secrets
import subprocess
from threading import Lock, Thread
from tools.qa.client_lifecycle.services import LABEL, output, run


@contextmanager
def outage_control(stack):
    if not re.fullmatch(r'qa-client-[0-9a-f]{16}', stack.owner):
        raise ValueError('Owned namespace required')
    token, lock = secrets.token_hex(32), Lock()

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup(); self.connection.settimeout(10)

        def log_message(self, *_):
            pass

        def do_POST(self):
            actions = {f'/{action}-{role}': (action, role)
                       for action in ('stop', 'start') for role in ('api', 'sfu')}
            if self.path not in actions or self.headers.get('Content-Length', '0') != '0':
                self.send_error(404); return
            if not secrets.compare_digest(self.headers.get('Authorization', ''), 'Bearer '+token):
                self.send_error(403); return
            action, role = actions[self.path]
            name = stack.owner+'-'+role
            with lock:
                try:
                    if ('container', name) not in stack.resources:
                        raise ValueError('Unowned resource')
                    owner = output('docker', 'inspect', name, '--format',
                                   '{{index .Config.Labels "'+LABEL+'"}}')
                    if owner != stack.owner:
                        raise ValueError('Foreign resource')
                    command = ('stop', '--time=0') if action == 'stop' else ('start',)
                    run('docker', *command, name, stdout=subprocess.DEVNULL)
                except Exception:
                    self.send_error(500, 'Owned outage action failed'); return
            self.send_response(204); self.end_headers()

    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    worker = Thread(target=server.serve_forever, daemon=True); worker.start()
    try:
        yield dict(base=f'http://127.0.0.1:{server.server_port}', token=token)
    finally:
        server.shutdown(); server.server_close(); worker.join(timeout=2)
