"""Fail the rollout on any observed gap, even if a later health check passes."""
from threading import Event, Thread
from time import monotonic

from tools.release.bundle.manifest import require


class Monitor:
    def __init__(self, probe, interval=0.25):
        self.probe = probe
        self.interval = interval
        self.paths = {'api_samples': '/api/v1/health', 'web_samples': '/'}
        self.counts = dict.fromkeys(self.paths, 0)
        self.slowest = dict.fromkeys(self.paths, 0)
        self.stop = Event()
        self.failed = Event()
        self.threads = [Thread(target=self.observe, args=(key,), daemon=True) for key in self.paths]

    def sample(self, key):
        start = monotonic()
        try:
            ok = self.probe(self.paths[key])
        except Exception:
            ok = False
        elapsed = int((monotonic() - start) * 1000)
        require(ok is True and elapsed <= 16000, 'HTTP continuity failed for ' + self.paths[key])
        self.slowest[key] = max(self.slowest[key], elapsed)
        self.counts[key] += 1

    def observe(self, key):
        try:
            while not self.stop.is_set():
                self.sample(key)
                self.stop.wait(self.interval)
        except Exception:
            self.failed.set()

    def __enter__(self):
        for key in self.paths:
            self.sample(key)
        for thread in self.threads:
            thread.start()
        return self

    def progress(self):
        previous = self.counts.copy()
        deadline = monotonic() + 21
        while any(self.counts[key] <= previous[key] for key in previous):
            require(not self.failed.wait(0.05) and monotonic() < deadline, 'HTTP observation missing')

    def __exit__(self, kind, value, trace):
        self.stop.set()
        for thread in self.threads:
            thread.join(timeout=21)
        if kind is None:
            require(not self.failed.is_set() and not any(t.is_alive() for t in self.threads),
                    'HTTP continuity check failed')
            for key in self.paths:
                self.sample(key)

    def receipt(self):
        return {'status': 'PASS', **self.counts, 'max_ms': max(self.slowest.values())}
