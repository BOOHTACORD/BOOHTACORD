"""Sample only the temporary deployment while Chromium actors are active."""
import json
import threading
import time

from .resources import read_sample


def monotonic_ms():
    return time.monotonic_ns() // 1_000_000


class ResourceWindow:
    def __init__(self, stack, progress_path):
        self.stack = stack
        self.progress_path = progress_path
        self.rows = []
        self.failure = False
        self.stop = threading.Event()
        self.thread = threading.Thread(target=self._observe, daemon=True)

    def __enter__(self):
        self.started = monotonic_ms()
        self.thread.start()
        return self

    def _observe(self):
        previous_joined = 0
        last_backoff = None
        while not self.stop.is_set():
            start = monotonic_ms()
            try:
                services = read_sample(self.stack)
            except Exception:
                self.failure = True
                return
            finish = monotonic_ms()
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

    def measurements(self, data, elapsed):
        # Same host only. Reject incompatible clock origins and incomplete driver runs.
        start, end = data.get('monotonicStartMs'), data.get('monotonicEndMs')
        wall = data.get('wallElapsedMs')
        if (any(type(v) is not int for v in (start, end, wall))
                or not self.started <= start < end <= self.finished
                or abs(end - start - elapsed) > 1000):
            raise RuntimeError('invalid-resource-window')
        rows = [row for row in self.rows if start <= row['start_ms'] <= row['end_ms'] <= end]
        if self.failure or len(rows) < 3:
            raise RuntimeError('insufficient-resource-samples')
        return dict(resource_samples=rows, resource_clock='host_monotonic_ms',
                    resource_window_start_ms=start, resource_window_end_ms=end,
                    wall_clock_delta_ms=wall - elapsed)

    def __exit__(self, *_exc):
        self.finished = monotonic_ms()
        self.stop.set()
        self.thread.join(timeout=15)
        if self.thread.is_alive():
            raise RuntimeError('resource-sampler-still-running')
