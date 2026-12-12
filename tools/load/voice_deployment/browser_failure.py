"""Parse only bounded failure diagnostics from the owned browser child."""
import json
import re

PREFIX = 'voice-actor-failure='
PHASES = {'context', 'login', 'room-navigation', 'voice-admission',
          'voice-ready', 'unmute', 'media-outbound'}
TAG = re.compile(r'^[a-zA-Z0-9_-]{1,48}$')


def bounded_value(value, depth=0):
    if depth > 4:
        return None
    if isinstance(value, bool):
        return value
    if type(value) is int and 0 <= value <= 100000:
        return value
    if isinstance(value, str) and TAG.fullmatch(value):
        return value
    if isinstance(value, dict) and len(value) <= 24:
        return {key: bounded_value(item, depth + 1) for key, item in value.items()
                if isinstance(key, str) and TAG.fullmatch(key)}
    return None


class BrowserFailure(RuntimeError):
    def __init__(self, stderr):
        lines = stderr.strip().splitlines()
        stage = lines[-1] if lines and re.fullmatch('[a-z-]{1,60}', lines[-1]) else 'browser-failure'
        super().__init__(stage)
        self.detail = None
        for line in reversed(lines):
            if line.startswith(PREFIX):
                self.detail = self._decode(line[len(PREFIX):])
                break

    @staticmethod
    def _decode(payload):
        if len(payload) > 4000:
            return None
        try:
            value = json.loads(payload)
        except ValueError:
            return None
        if not isinstance(value, dict):
            return None
        ordinal, phase, elapsed = (value.get(name) for name in ('ordinal', 'phase', 'elapsedMs'))
        if (type(ordinal) is not int or not 1 <= ordinal <= 100 or not isinstance(phase, str)
                or phase not in PHASES or type(elapsed) is not int or not 0 <= elapsed <= 120000):
            return None
        return dict(ordinal=ordinal, phase=phase, elapsed_ms=elapsed,
                    measured=bounded_value(value.get('measured')))
