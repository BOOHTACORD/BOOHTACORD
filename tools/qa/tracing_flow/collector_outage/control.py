"""Pause the QA Collector container and keep the telemetry outage bounded."""
import time
from pathlib import Path

from ..tempo_outage.tempo_control import docker, owned_container, state, wait_for_marker

CUT_TIMEOUT = 85
MARKER_TIMEOUT = 75
WINDOW_GAP = 30
MIN_PAUSED = 70
POLL = 0.2


def _hold(child, collector, tempo, deadline):
    while time.monotonic() < deadline:
        if child.poll() is not None:
            raise RuntimeError('browser runner exited')
        if state(collector) != 'true/true' or state(tempo) != 'true/false':
            raise RuntimeError('fixture state changed during outage')
        time.sleep(POLL)


def during_collector_outage(stack, sync: Path, child, *, read_window=None) -> float:
    wait_for_marker(sync / 'cut', CUT_TIMEOUT, child)
    collector = owned_container(stack, 'collector')
    tempo = owned_container(stack, 'tempo')
    if state(collector) != 'true/false' or state(tempo) != 'true/false':
        raise RuntimeError('fixture containers must be running')
    try:
        docker('pause', collector)
        if state(collector) != 'true/true':
            raise RuntimeError('collector pause not observed')
        paused_at = time.monotonic()
        (sync / 'paused').touch(exist_ok=False)
        wait_for_marker(sync / 'early', MARKER_TIMEOUT, child)
        early_at = time.monotonic()
        if read_window is not None:
            read_window(sync / 'early')
        _hold(child, collector, tempo, early_at + WINDOW_GAP)
        (sync / 'late-window').touch(exist_ok=False)
        wait_for_marker(sync / 'late', MARKER_TIMEOUT, child)
        if read_window is not None:
            read_window(sync / 'late')
        _hold(child, collector, tempo, paused_at + MIN_PAUSED)
        if child.poll() is not None or state(collector) != 'true/true' or state(tempo) != 'true/false':
            raise RuntimeError('fixture state changed before restoration')
        paused_for = time.monotonic() - paused_at
        if paused_for < MIN_PAUSED:
            raise RuntimeError('collector paused for too short a window')
    finally:
        # A failed pause command can still leave the container paused, so the
        # finally re-reads state and only ever unpauses this fixture-owned id.
        if state(collector) == 'true/true':
            docker('unpause', collector)
        if state(collector) != 'true/false':
            raise RuntimeError('collector unpause failed')
    (sync / 'restored').touch(exist_ok=False)
    return paused_for
