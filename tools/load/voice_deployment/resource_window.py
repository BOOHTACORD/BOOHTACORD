import json
"""Sample only the temporary deployment while Chromium actors are active."""
import threading
import time

from .resources import read_sample


class ResourceWindow:
    def __init__(self, stack, progress_path):
        self.stack = stack
        self.progress_path = progress_path
        self.rows = []
        self.failure = False
        self.stop = threading.Event()
        self.thread = threading.Thread(target=self._observe, daemon=True)

    def __enter__(self):
        self.thread.start()
        return self

    def _observe(self):
        previous_joined = 0
        last_backoff = None
        while not self.stop.is_set():
            start = time.time_ns() // 1_000_000
            try:
                services = read_sample(self.stack)
            except Exception:
                self.failure = True
                return
            finish = time.time_ns() // 1_000_000
            self.rows.append(dict(start_ms=start, end_ms=finish, services=services))
            try:
                joined = int(self.progress_path.read_text(encoding='ascii'))
            except (OSError, ValueError):
                joined = previous_joined
            if previous_joined < joined <= 100:
                print(f'Owned actors joined: {joined}', flush=True)
                previous_joined = joined
            try:
                pause = json.loads(self.progress_path.with_name('voice-login-backoff.json').read_text(encoding='ascii'))
                if pause != last_backoff:
                    print(f"Owned actor {pause['ordinal']} honoring Retry-After: {pause['ms']} ms", flush=True)
                    last_backoff = pause
            except (OSError, ValueError, KeyError):
                pass
            self.stop.wait(5)

    def measurements(self, start, end):
        rows = [row for row in self.rows if start <= row['start_ms'] <= row['end_ms'] <= end]
        if self.failure or len(rows) < 3:
            raise RuntimeError('insufficient-resource-samples')
        return rows

    def __exit__(self, *_exc):
        self.stop.set()
        self.thread.join(timeout=15)
        if self.thread.is_alive():
            raise RuntimeError('resource-sampler-still-running')
