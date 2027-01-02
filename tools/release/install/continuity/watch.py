"""Track actual active SFU sessions without exporting room or participant IDs."""
from threading import Event, Thread
from time import monotonic

from .outcome import VoiceFailure
from .room_service import participants, require_idle

__all__ = ["Watch", "participants", "require_idle"]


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
            raise self.failure from None
        if self.failed.is_set():
            self.fail('unavailable', len(self.current))

    def sample(self):
        self.check()
        started = monotonic()
        try:
            snapshot = self.read()
            active, disconnected = (snapshot, set()) if isinstance(snapshot, set) else snapshot
        except Exception:
            self.fail('unavailable', len(self.current))
        if monotonic() - started > 5:
            self.fail('unavailable', len(self.current))
        self.compare(active, disconnected)
        self.seen.update(active)
        self.current = active
        self.samples += 1

    def compare(self, active, disconnected):
        missing = self.current - active
        try:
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

    def _observe(self):
        try:
            while not self.stop.is_set():
                self.sample()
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
