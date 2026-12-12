"""Parse the disposable collector's Prometheus text into a queue snapshot.

Only the otlphttp/tempo exporter series are in scope. Parsing is fail-closed:
a missing, duplicated, malformed or negative sample raises instead of
defaulting, so proves_pressure can never be satisfied by an absent signal.
"""
import re
from dataclasses import dataclass

EXPORTER = 'otlphttp/tempo'
_SIZE = 'otelcol_exporter_queue_size'
_CAPACITY = 'otelcol_exporter_queue_capacity'
_FAILED = 'otelcol_exporter_enqueue_failed_spans'
_SERIES = (_SIZE, _CAPACITY, _FAILED)

_SAMPLE = re.compile(
    r'(?P<name>[A-Za-z_:][A-Za-z0-9_:]*)'
    r'(?:\{(?P<labels>[^{}]*)\})?'
    r'[ \t]+(?P<rest>\S.*)')
_LABEL = re.compile(r'([A-Za-z_][A-Za-z0-9_:.]*)="([^"]*)"')
_VALUE = re.compile(r'[0-9]+')


class QueueParseError(ValueError):
    """The exposition cannot yield one unambiguous queue snapshot."""


@dataclass(frozen=True)
class QueueSnapshot:
    size: int
    capacity: int
    failed_spans: int


def _exporter(labels):
    if labels is None:
        return None
    pairs = []
    for part in labels.split(','):
        match = _LABEL.fullmatch(part.strip())
        if match is None:
            raise QueueParseError('malformed label block: ' + repr(labels))
        pairs.append(match.groups())
    exporters = [value for name, value in pairs if name == 'exporter']
    if len(exporters) > 1:
        raise QueueParseError('ambiguous exporter labels: ' + repr(labels))
    return exporters[0] if exporters else None


def _nonnegative(raw):
    if _VALUE.fullmatch(raw) is None:
        raise QueueParseError('invalid queue value: ' + repr(raw))
    return int(raw)


def read_queue(text):
    """Return the otlphttp/tempo queue snapshot carried by exposition text."""
    found = {}
    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        match = _SAMPLE.match(line)
        if match is None:
            raise QueueParseError('line %d: malformed sample: %r' % (number, raw))
        name = match['name']
        if name not in _SERIES or _exporter(match['labels']) != EXPORTER:
            continue
        tokens = match['rest'].split()
        if len(tokens) > 2:
            raise QueueParseError('line %d: ambiguous sample: %r' % (number, raw))
        value = _nonnegative(tokens[0])
        if name in found:
            raise QueueParseError('line %d: duplicate series %s' % (number, name))
        found[name] = value
    missing = [name for name in _SERIES if name not in found]
    if missing:
        raise QueueParseError('missing series: ' + ', '.join(missing))
    return QueueSnapshot(size=found[_SIZE], capacity=found[_CAPACITY],
                         failed_spans=found[_FAILED])


def proves_pressure(before, after, expected_capacity):
    """True only when both snapshots carry the configured capacity, the queue
    was below capacity before, sits at capacity after, and enqueues failed in
    between. A missing snapshot fails closed to False."""
    if before is None or after is None:
        return False
    if before.capacity != expected_capacity or after.capacity != expected_capacity:
        return False
    return (before.size < expected_capacity
            and after.size == expected_capacity
            and after.failed_spans > before.failed_spans)
