"""Track actual active SFU sessions without exporting room or participant IDs."""
from threading import Event, Thread
from time import monotonic

from tools.release.bundle.manifest import require
from .outcome import VoiceFailure


def participants(endpoint):
    active, client_disconnects = set(), set()
    for room in endpoint.rooms():
        if not room['name'].startswith('voice:'):
            continue
        for person in endpoint.people(room['name']):
            if person.get('state') in ('ACTIVE', 2):
                pair = room['sid'], person['sid']
                require(all(isinstance(x, str) and x for x in pair), 'Invalid voice session')
                active.add(pair)
            elif person.get('state') in ('DISCONNECTED', 3):
                reason = person.get('disconnectReason', person.get('disconnect_reason'))
                if reason == 'CLIENT_INITIATED' or (type(reason) is int and reason == 1):
                    client_disconnects.add((room['sid'], person['sid']))
    return active, client_disconnects


def require_idle(endpoint):
    for room in endpoint.rooms():
        if room['name'].startswith('voice:'):
            count = room.get('num_participants', room.get('numParticipants', 0))
            require(not count and not endpoint.people(room['name']), 'Active voice blocks maintenance rollout')


class Watch:
    def __init__(self, read, interval=1, *, confirmed_exits=None):
        self.phase = 'before_switch'
        self.confirmed_exits = confirmed_exits
        self.exits = {}
        self.current = set()
        self.failure = None
        self.read = read
        self.interval = interval
        self.samples = 0
        self.seen = set()
        self.stop = Event()
        self.failed = Event()
        self.thread = Thread(target=self._observe, daemon=True)

    def fail(self, reason, count):
        self.failure = VoiceFailure(self.phase, reason, count)
        self.failed.set()
        raise self.failure from None

    def check(self):
        if self.failure:
            raise self.failure
        if self.failed.is_set():
            self.fail('unavailable', len(self.current))

    def sample(self):
        self.check()
        try:
            snapshot = self.read()
            active, disconnected = (snapshot, set()) if isinstance(snapshot, set) else snapshot
            missing = self.current - active
            # Only a separate, authenticated intent source can clear a specific
            # departure. SFU CLIENT_INITIATED alone is not a user decision.
            confirmed = missing & self.confirmed_exits() if missing and self.confirmed_exits else set()
        except Exception:
            self.fail('unavailable', len(self.current))
        unknown = missing - confirmed
        if unknown:
            self.fail('client_disconnect' if unknown <= disconnected else 'missing', len(unknown))
        if confirmed:
            self.exits[self.phase] = self.exits.get(self.phase, 0) + len(confirmed)
        self.seen.update(active)
        self.current = active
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
        self.check()
        if self.samples <= previous:
            self.fail('unavailable', len(self.current))

    def __exit__(self, kind, value, trace):
        self.stop.set()
        self.thread.join(timeout=6)
        if kind is None:
            self.check()
            if self.thread.is_alive():
                self.fail('unavailable', len(self.current))
            self.sample()
            if self.samples < 3:
                self.fail('unavailable', len(self.current))

    def receipt(self):
        self.check()
        return {'status': 'PASS' if self.seen else 'IDLE',
                **({'confirmed_exits': dict(self.exits)} if self.exits else {}),
                'participants': len(self.seen), 'samples': self.samples}
