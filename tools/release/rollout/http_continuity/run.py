"""Linux Docker exercise through the real Caddyfile with delayed replacements."""
import argparse
from contextlib import nullcontext
from concurrent.futures import ThreadPoolExecutor
import http.client
from pathlib import Path
import secrets
import subprocess
import tempfile
from threading import Event
import time

from .stack import request, stack
from tools.release.install.continuity.switch import switch
from tools.release.install.continuity import proxy as routing


def exercise(directory, baseline):
    file = directory / 'compose.json'
    compose = ['docker', 'compose', '-p', 'http-check-' + secrets.token_hex(6), '-f', str(file)]
    _, release = stack(file)

    def container(name):
        return subprocess.check_output([*compose, 'ps', '-q', name], text=True).strip()

    release('before')
    try:
        subprocess.run([*compose, 'up', '-d'], check=True)
        proxy = container('proxy')
        address = subprocess.check_output(['docker', 'inspect', '--format',
            '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}', proxy], text=True).strip()
        paths = ('/api/v1/health', '/', '/api/v1/auth/login', '/api/v1/channels/test/attachments')
        stop = Event()

        def sample(path):
            body = {paths[2]: b'fixture', paths[3]: b'x' * 262144}.get(path)
            rows = []
            while not stop.is_set():
                start = time.monotonic()
                try:
                    code, response = request(address, path, body)
                    if code == 200 and response not in ((body,) if body else (b'before', b'after')):
                        code = -1
                except (OSError, http.client.HTTPException) as exc:
                    print(path, type(exc).__name__)
                    code = 0
                rows.append((code, time.monotonic() - start))
                stop.wait(0.07)
            return rows

        for _ in range(50):
            try:
                if all(request(address, path) == (200, b'before') for path in paths[:2]):
                    break
            except OSError:
                pass
            time.sleep(0.1)
        else:
            raise RuntimeError('Old release unavailable')
        if not baseline:
            routing.ensure(compose, lambda: None)
            routing.ensure(compose, lambda: (_ for _ in ()).throw(RuntimeError('Redundant reload')))
        release('after')
        with ThreadPoolExecutor(len(paths) + 1) as pool:
            probes = [pool.submit(sample, path) for path in paths]
            try:
                time.sleep(0.3)
                with nullcontext() if baseline else routing.barrier(compose):
                    if not baseline:
                        held = pool.submit(request, address, '/api/held', b'unchanged')
                        time.sleep(0.25)
                        if held.done():
                            raise RuntimeError('Write reached the old API after admission closed')
                    switch(compose, False)
                    time.sleep(2.5)
                if not baseline and held.result() != (200, b'after:unchanged'):
                    raise RuntimeError('Queued write did not reach new API intact')
                time.sleep(0.3)
            finally:
                stop.set()
        for path in paths[:2]:
            if request(address, path) != (200, b'after') or container('proxy') != proxy:
                raise RuntimeError('Switch did not reach new upstream with the same proxy')
        failed = 0
        for path, probe in zip(paths, probes):
            rows = probe.result()
            errors = [status for status, _ in rows if status != 200]
            print(path, 'samples', len(rows), 'failed', len(errors), set(errors),
                  'max seconds', round(max(t for _, t in rows), 3))
            failed += len(errors)
            if baseline and 502 not in errors:
                raise RuntimeError('Baseline did not reproduce HTTP 502 on ' + path)
            if not baseline and max(t for _, t in rows) < 1:
                raise RuntimeError('Probe missed delayed startup on ' + path)
        if not baseline:
            dropped, _ = request(address, '/api/drop', b'once')
            if dropped != 502:
                raise RuntimeError('Lost response must surface')
            logs = subprocess.check_output(['docker', 'logs', container('api')], text=True)
            if logs.splitlines().count('drop') != 1:
                raise RuntimeError('Unsafe POST replay')
            print('Dropped POST accepted exactly once')
        if bool(failed) != baseline:
            raise RuntimeError('Unexpected HTTP continuity outcome')
    finally:
        subprocess.run([*compose, 'down', '--volumes', '--timeout', '2'], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--baseline', action='store_true')
    with tempfile.TemporaryDirectory() as tmp:
        exercise(Path(tmp), parser.parse_args().baseline)
