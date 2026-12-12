"""Authenticated loopback outage control restricted to this fixture's API/SFU."""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import re
import secrets
import subprocess
import time
from threading import Lock, Thread
from tools.qa.client_lifecycle.services import LABEL, run

DOCKER_TIMEOUT_SECONDS = 35
CONTROL_TIMEOUT_MS = 75000
LOCK_TIMEOUT_SECONDS = 2


def inspect_owner(name, timeout=DOCKER_TIMEOUT_SECONDS):
    # The shared services.output cannot take a timeout, so the label read stays local.
    return subprocess.check_output(('docker', 'inspect', name, '--format',
        '{{index .Config.Labels "'+LABEL+'"}}'), text=True, timeout=timeout).strip()


@contextmanager
def outage_control(stack, maintenance=False):
    if not re.fullmatch(r'qa-client-[0-9a-f]{16}', stack.owner):
        raise ValueError('Owned namespace required')
    token, lock = secrets.token_hex(32), Lock()
    diagnostics = []

    def record(stage, action, role, began, outcome):
        if len(diagnostics) < 128:
            diagnostics.append({'stage': stage, 'action': action, 'role': role,
                                'elapsed_ms': round((time.monotonic()-began)*1000, 1),
                                'outcome': outcome})

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup(); self.connection.settimeout(10)

        def log_message(self, *_):
            pass

        def do_POST(self):
            actions = {f'/{action}-{role}': (action, role)
                       for action in ('stop', 'start') for role in ('api', 'sfu')}
            if maintenance:
                actions.update({f'/maintenance-{mode}': (mode, 'api') for mode in ('enable', 'disable')})
            if self.path not in actions or self.headers.get('Content-Length', '0') != '0':
                self.send_error(404); return
            if not secrets.compare_digest(self.headers.get('Authorization', ''), 'Bearer '+token):
                self.send_error(403); return
            action, role = actions[self.path]
            name = stack.owner+'-'+role
            began = time.monotonic()
            outcome = 'inspect-failed'
            if not lock.acquire(timeout=LOCK_TIMEOUT_SECONDS):
                record('lock', action, role, began, 'lock-timeout')
                self.send_error(500, 'Owned outage action failed'); return
            began = time.monotonic()
            try:
                try:
                    if ('container', name) not in stack.resources:
                        outcome = 'unowned'; raise ValueError('Unowned resource')
                    owner = inspect_owner(name)
                    if owner != stack.owner:
                        outcome = 'foreign'; raise ValueError('Foreign resource')
                except subprocess.TimeoutExpired:
                    record('ownership', action, role, began, 'timeout')
                    self.send_error(500, 'Owned outage action failed'); return
                except Exception:
                    record('ownership', action, role, began, outcome)
                    self.send_error(500, 'Owned outage action failed'); return
                record('ownership', action, role, began, 'ok')
                if action in ('enable', 'disable'):
                    command = ('exec', name, '/maintenance-admission', '--' + action)
                else:
                    command = ('stop', '--time=0', name) if action == 'stop' else ('start', name)
                began = time.monotonic()
                try:
                    run('docker', *command, stdout=subprocess.DEVNULL,
                        timeout=DOCKER_TIMEOUT_SECONDS)
                except subprocess.TimeoutExpired:
                    record('docker', action, role, began, 'timeout')
                    self.send_error(500, 'Owned outage action failed'); return
                except Exception:
                    record('docker', action, role, began, 'command-failed')
                    self.send_error(500, 'Owned outage action failed'); return
                record('docker', action, role, began, 'ok')
            finally:
                lock.release()
            began = time.monotonic()
            try:
                self.send_response(204); self.end_headers()
            except (BrokenPipeError, ConnectionError):
                record('ack', action, role, began, 'disconnected'); return
            except Exception:
                record('ack', action, role, began, 'send-failed'); return
            record('ack', action, role, began, 'ok')

    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    worker = Thread(target=server.serve_forever, daemon=True); worker.start()
    try:
        yield dict(base=f'http://127.0.0.1:{server.server_port}', token=token,
                   timeout_ms=CONTROL_TIMEOUT_MS, diagnostics=diagnostics)
    finally:
        server.shutdown(); server.server_close(); worker.join(timeout=2)
