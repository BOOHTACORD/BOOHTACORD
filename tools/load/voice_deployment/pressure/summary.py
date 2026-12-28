"""Pair a local observer stream with the driver's monotonic media window on the same host."""
import argparse
import json
from pathlib import Path
import re

from .observe import ROLES

COUNTERS = ('rx_drops', 'tx_drops', 'rx_bytes', 'tx_bytes', 'cpu_usec', 'throttled_usec')
GAUGES = ('processes', 'fd_sum', 'rss_sum_bytes', 'tcp_send_queue', 'tcp_receive_queue',
          'udp_send_queue', 'udp_receive_queue', 'udp_open_socket_drops')


def _number(value):
    return type(value) is int and value >= 0


def _window(rows, start, end):
    selected, previous, gaps = [], 0, 0
    for row in rows:
        if 'gap' in row or 'stop' in row:
            if not _number(row['at_ms']):
                raise ValueError('bad-marker')
            if start <= row['at_ms'] <= end:
                gaps += 1
            continue
        a, b = row['start_ms'], row['end_ms']
        if not _number(a) or not _number(b) or not previous <= a <= b:
            raise ValueError('invalid-sample-order')
        previous = b
        if start <= a and b <= end:
            services = row['services']
            if set(services) != set(ROLES):
                raise ValueError('missing-service')
            for service in services.values():
                if any(not _number(service.get(k)) for k in GAUGES + COUNTERS):
                    raise ValueError('missing-metric')
            selected.append(row)
    if len(selected) < 3:
        raise ValueError('missing-media-samples')
    return selected, gaps


def summarize(report, stream):
    if report['outcome'] != 'DIAGNOSTIC_PASS' or report['resource_clock'] != 'host_monotonic_ms':
        raise ValueError('missing-media-interval')
    images = stream[0]['images']
    if set(images) != set(ROLES) or not all(re.fullmatch('sha256:[a-f0-9]{64}', v) for v in images.values()):
        raise ValueError('bad-images')
    for role in ('api', 'db', 'sfu'):
        if images[role] != report['environment']['services'][role]['image']:
            raise ValueError('different-service-image')
    start, end = report['resource_window_start_ms'], report['resource_window_end_ms']
    if not _number(start) or not _number(end) or start >= end:
        raise ValueError('bad-interval')
    rows, gaps = _window(stream[1:], start, end)
    peak, delta = {}, {}
    for role in ROLES:
        values = [row['services'][role] for row in rows]
        peak[role] = {k: max(value[k] for value in values) for k in GAUGES}
        if any(b[k] < a[k] for a, b in zip(values, values[1:]) for k in COUNTERS):
            raise ValueError('counter-reset')
        delta[role] = {k: values[-1][k] - values[0][k] for k in COUNTERS}
    return dict(images=images, samples=len(rows), gaps=gaps, peak=peak, delta=delta,
                intervals_ms=[[r['start_ms'], r['end_ms']] for r in rows])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('report', type=Path)
    parser.add_argument('stream', type=Path)
    args = parser.parse_args()
    try:
        diagnostic = json.loads(args.report.read_text(encoding='utf-8'))
        observations = [json.loads(line) for line in args.stream.read_text(encoding='utf-8').splitlines()]
        print(json.dumps(summarize(diagnostic, observations), indent=2, sort_keys=True))
    except (OSError, ValueError, IndexError, KeyError, TypeError):
        raise SystemExit('invalid-pressure-evidence') from None
