"""Hold the owned Tempo paused past the Collector retry horizon and verify expiry drops."""
import time
from datetime import datetime, timezone
from pathlib import Path

from .tempo_control import docker, owned_container, state, wait_for_marker

EXPORTER = 'otlphttp/tempo'
MIN_PAUSE = 36
MARKER_TIMEOUT = 60


def _expiry_line(line):
    text = line.lower()
    return (EXPORTER in text and 'dropping data' in text and
            any(reason in text for reason in ('no more retries left', 'retry budget exceeded',
                                               'retries exhausted', 'retry expired')))

def _expiry_window(tempo, collector, sync, child, marker):
    wait_for_marker(sync / marker, MARKER_TIMEOUT, child)
    if state(tempo) != 'true/true' or state(collector) != 'true/false':
        raise RuntimeError('fixture state changed during expiry window')
    # Subsecond precision keeps an earlier failure from satisfying the freshness check.
    since = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
    started = time.monotonic()
    while True:
        if child.poll() is not None:
            raise RuntimeError('chromium runner exited')
        elapsed = time.monotonic() - started
        if elapsed < MIN_PAUSE:
            time.sleep(min(0.2, MIN_PAUSE - elapsed))
            continue
        remaining = MARKER_TIMEOUT - elapsed
        if remaining <= 0:
            raise RuntimeError('collector export expiry not observed')
        logs = docker('logs', '--since', since, '--timestamps', collector,
                      merge=True, timeout=remaining)
        if any(_expiry_line(line) for line in logs.splitlines()):
            if state(tempo) != 'true/true' or state(collector) != 'true/false':
                raise RuntimeError('fixture state changed before expiry observation')
            return
        time.sleep(min(1.0, remaining))


def during_tempo_expiry(stack, sync: Path, child) -> float:
    wait_for_marker(sync / 'cut', 85, child)
    tempo = owned_container(stack, 'tempo')
    collector = owned_container(stack, 'collector')
    if state(tempo) != 'true/false' or state(collector) != 'true/false':
        raise RuntimeError('fixture containers must be running')
    try:
        docker('pause', tempo)
        if state(tempo) != 'true/true':
            raise RuntimeError('tempo pause not observed')
        paused_at = time.monotonic()
        (sync / 'paused').touch(exist_ok=False)
        _expiry_window(tempo, collector, sync, child, 'early')
        (sync / 'late-window').touch(exist_ok=False)
        _expiry_window(tempo, collector, sync, child, 'late')
        if state(tempo) != 'true/true' or state(collector) != 'true/false':
            raise RuntimeError('fixture state changed before release')
    finally:
        if state(tempo) == 'true/true':
            docker('unpause', tempo)
        if state(tempo) != 'true/false':
            raise RuntimeError('tempo unpause failed')
    (sync / 'restored').touch(exist_ok=False)
    return time.monotonic() - paused_at
