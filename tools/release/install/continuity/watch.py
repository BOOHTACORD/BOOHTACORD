"""Track actual active SFU sessions without exporting room or participant IDs."""
from threading import Event, Thread
from time import monotonic

from tools.release.bundle.manifest import require


def participants(endpoint):
    active = set()
    for room in endpoint.rooms():
        if not room['name'].startswith('voice:'):
            continue
        for person in endpoint.people(room['name']):
            if person.get('state') in ('ACTIVE', 2):
                pair = room['sid'], person['sid']
                require(all(isinstance(x, str) and x for x in pair), 'Invalid voice session')
                active.add(pair)
    return active


def require_idle(endpoint):
    for room in endpoint.rooms():
        if room['name'].startswith('voice:'):
            count = room.get('num_participants', room.get('numParticipants', 0))
            require(not count and not endpoint.people(room['name']), 'Active voice blocks maintenance rollout')


class Watch:
    def __init__(self, read, interval=1):
        self.read = read
        self.interval = interval
        self.samples = 0
        self.seen = set()
        self.stop = Event()
        self.failed = Event()
        self.thread = Thread(target=self._observe, daemon=True)

    def sample(self):
        try:
            current = self.read()
        except Exception:
            raise ValueError('Voice continuity probe unavailable') from None
        require(self.seen <= current, 'Voice continuity lost')
        self.seen.update(current)
        self.samples += 1

    def _observe(self):
        try:
            while not self.stop.is_set():
                started = monotonic()
                self.sample()
                require(monotonic() - started <= 5, 'Voice probe exceeded observation budget')
                self.stop.wait(self.interval)
        except Exception:
            self.failed.set()

    def __enter__(self):
        self.sample()
        self.thread.start()
        return self

    def require_progress(self, previous):
        deadline = monotonic() + 6
        while self.samples <= previous and not self.failed.is_set() and monotonic() < deadline:
            self.failed.wait(0.05)
        require(self.samples > previous and not self.failed.is_set(), 'Voice continuity observation missing')

    def __exit__(self, kind, value, trace):
        self.stop.set()
        self.thread.join(timeout=6)
        if kind is None:
            require(not self.failed.is_set() and not self.thread.is_alive(), 'Voice continuity check failed')
            self.sample()
            require(self.samples >= 3, 'Voice continuity observation missing')

    def receipt(self):
        return {'status': 'PASS' if self.seen else 'IDLE',
                'participants': len(self.seen), 'samples': self.samples}
