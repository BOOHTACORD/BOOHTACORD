"""Resolve only exact authenticated manual exits on the observed SFU connection."""
from contextlib import contextmanager
from threading import Lock
from time import monotonic

from .leave_audit import LeaveAudit, binding
from .outcome import VoiceFailure
from .watch import Watch, participants


class SessionWatch(Watch):
    def __init__(self, service, audit):
        self.completed = False
        self.service = service
        self.audit = audit
        self.floor = None
        self.previous = {}
        self.pending = {}
        self.retired = set()
        self.consumed = set()
        self.lock = Lock()
        super().__init__(self.snapshot)

    def snapshot(self):
        self.bindings = {}
        def remember(pair, room, person):
            self.bindings[pair] = binding(room, person)
        def start():
            if self.floor is None:
                self.floor = self.audit.floor()
        return participants(self.service, remember, start)

    @contextmanager
    def locked(self):
        if not self.lock.acquire(timeout=6):
            self.reject(self.phase, 'unavailable', len(self.current))
        try:
            yield
        finally:
            self.lock.release()

    def sample(self):
        with self.locked():
            super().sample()

    def compare(self, active, disconnected):
        self.check()
        reused = active & self.retired
        if reused:
            self.fail('missing', len(reused))
        missing = self.current - active
        if len(self.pending) + len(missing) > 256:
            self.fail('unavailable', len(missing))
        for pair in missing:
            key = self.previous.get(pair)
            reason = 'client_disconnect' if pair in disconnected else 'missing'
            if not key:
                self.fail(reason, len(missing))
            self.pending[pair] = (key, self.phase, reason, monotonic())
            self.retired.add(pair)
        self.previous = self.bindings

    def check(self):
        if self.failure and self.completed:
            self.failure.switch_status = 'completed'
        super().check()

    def reject(self, phase, reason, count):
        self.failure = VoiceFailure(phase, reason, count)
        self.failed.set()
        self.check()

    def settle(self):
        self.check()
        if not self.pending:
            return
        rows = list(self.pending.values())
        keys = {row[0] for row in rows}
        try:
            verified = self.audit.matches(self.floor, keys)
        except Exception:
            self.reject(rows[0][1], 'unavailable', len(rows))
        unknown = [row for row in rows if row[0] not in verified or monotonic() - row[3] > 30]
        if len(keys) != len(rows) or keys & self.consumed:
            self.reject(rows[0][1], 'missing', len(rows))
        if unknown:
            phase = unknown[0][1]
            losses = [row for row in unknown if row[1] == phase]
            reason = 'client_disconnect' if all(row[2] == 'client_disconnect' for row in losses) else 'missing'
            self.reject(phase, reason, len(losses))
        for _, phase, _, _ in rows:
            self.exits[phase] = self.exits.get(phase, 0) + 1
        self.consumed.update(keys)
        self.pending.clear()

    def begin_switch(self):
        with self.locked():
            self.settle()
            self.phase = 'during_switch'

    def finish_switch(self):
        self.completed = True
        with self.locked():
            self.phase = 'after_switch'
            self.check()

    def __exit__(self, kind, value, trace):
        super().__exit__(kind, value, trace)
        if kind and not isinstance(value, VoiceFailure):
            self.receipt()

    def receipt(self):
        # Caddy can defer DELETE during the handover until writes resume.
        with self.locked():
            self.settle()
            return super().receipt()


def session_watch(service, audit=None):
    return SessionWatch(service, LeaveAudit() if audit is None else audit)
