"""Exercise the pinned queue using owned services and measured counter baselines."""
import time
from urllib.request import build_opener, ProxyHandler

from ..tempo_outage.tempo_control import docker, owned_container, state, wait_for_marker
from .batches import fixture_port, send_until
from .metrics import proves_pressure, read_queue

CAPACITY = 128
SCRAPE = 'http://127.0.0.1:25188/metrics'
FAILED = 'otelcol_exporter_enqueue_failed_spans{'


def scrape():
    with build_opener(ProxyHandler({})).open(SCRAPE, timeout=2) as response:
        body = response.read(262145)
    if len(body) > 262144:
        raise RuntimeError('oversized fixture metric exposition')
    return body.decode('utf-8')


def paused_tempo(stack, during):
    tempo = owned_container(stack, 'tempo')
    fixture_port(stack, 'collector', '8888/tcp', 25188)
    if state(tempo) != 'true/false':
        raise RuntimeError('owned Tempo is not ready')
    try:
        docker('pause', tempo)
        if state(tempo) != 'true/true':
            raise RuntimeError('owned Tempo not paused')
        return during(tempo)
    finally:
        if state(tempo) == 'true/true':
            docker('unpause', tempo)
        if state(tempo) != 'true/false':
            raise RuntimeError('owned Tempo was not restored')


def seed_counter():
    text = scrape()
    if not any(line.startswith(FAILED) for line in text.splitlines()):
        return None
    snapshot = read_queue(text)
    return snapshot if snapshot.size == CAPACITY and snapshot.failed_spans else None


def initialize_counter(stack):
    paused_tempo(stack, lambda _: send_until(stack, seed_counter))
    deadline = time.monotonic() + 55
    while time.monotonic() < deadline:
        drained = read_queue(scrape())
        if drained.size == 0:
            return
        time.sleep(.5)
    raise RuntimeError('calibration did not drain')


def exercise_pressure(stack, sync, child, *, readings):
    wait_for_marker(sync / 'cut', 85, child)
    before = read_queue(scrape())
    if before.capacity != CAPACITY or before.size >= CAPACITY:
        raise RuntimeError('queue is not ready for selective pressure')

    def at_pressure():
        snapshot = read_queue(scrape())
        return snapshot if proves_pressure(before, snapshot, CAPACITY) else None

    def journey(tempo):
        started = time.monotonic()
        batches, peak = send_until(stack, at_pressure)
        (sync / 'paused').touch(exist_ok=False)
        wait_for_marker(sync / 'early', 45, child)
        during_send = read_queue(scrape())
        if not proves_pressure(before, during_send, CAPACITY) or state(tempo) != 'true/true':
            raise RuntimeError('queue was not full at the browser delivery checkpoint')
        readings.update(before=before, peak=peak, during_send=during_send, batches=batches)
        (sync / 'late-window').touch(exist_ok=False)
        wait_for_marker(sync / 'late', 45, child)
        return time.monotonic() - started

    duration = paused_tempo(stack, journey)
    (sync / 'restored').touch(exist_ok=False)
    return duration
