"""Synchronous resource sampler for the locally owned #665 diagnostic Docker stack.

read_sample(stack) verifies api/sfu/db ownership, takes one bounded docker stats snapshot and
returns role-keyed records: CPU percent (may exceed 100), memory usage/limit bytes, cumulative
network rx/tx bytes and PIDs. Decimal (kB/GB) and binary (KiB/GiB) scales stay distinct; one
sample never yields rates. Errors are fixed: no names, paths, identifiers or docker stdout.
"""
import json
import math
import re
import subprocess

from tools.load.guard.ownership import owned

ROLES = ('api', 'sfu', 'db')
STATS_TIMEOUT_SECONDS = 12
SIZE_UNITS = {'B': 1, 'kB': 1000, 'KB': 1000, 'MB': 1000 ** 2, 'GB': 1000 ** 3, 'TB': 1000 ** 4,
              'KiB': 1024, 'MiB': 1024 ** 2, 'GiB': 1024 ** 3, 'TiB': 1024 ** 4}


class ResourceSampleError(RuntimeError):
    """Raised when the bounded snapshot is unavailable or a field is unusable."""


def _percent(text):
    if not isinstance(text, str) or not text.strip().endswith('%'):
        raise ResourceSampleError('invalid cpu percentage')
    try:
        value = float(text.strip()[:-1])
    except ValueError:
        raise ResourceSampleError('invalid cpu percentage') from None
    if not math.isfinite(value) or value < 0:
        raise ResourceSampleError('invalid cpu percentage')
    return value


def _bytes(text):
    token = text.strip() if isinstance(text, str) else ''
    match = re.fullmatch(r'([0-9]+(?:\.[0-9]+)?)\s*([A-Za-z]+)', token)
    if match is None or match.group(2) not in SIZE_UNITS:
        raise ResourceSampleError('invalid size field')
    size = float(match.group(1)) * SIZE_UNITS[match.group(2)]
    if not math.isfinite(size):
        raise ResourceSampleError('invalid size field')
    return round(size)


def _pair(text):
    if not isinstance(text, str) or text.count('/') != 1:
        raise ResourceSampleError('invalid paired field')
    first, second = text.split('/')
    return _bytes(first), _bytes(second)


def _pids(text):
    token = text.strip() if isinstance(text, str) else ''
    if not token.isdigit():
        raise ResourceSampleError('invalid pid count')
    return int(token)


def _record(row):
    usage, limit = _pair(row.get('MemUsage'))
    if limit <= 0:
        raise ResourceSampleError('invalid memory limit')
    rx, tx = _pair(row.get('NetIO'))  # Docker NetIO order is received / transmitted.
    return {'cpu_percent': _percent(row.get('CPUPerc')),
            'memory_usage_bytes': usage, 'memory_limit_bytes': limit,
            'network_rx_bytes': rx, 'network_tx_bytes': tx,
            'pids': _pids(row.get('PIDs'))}


def _stats_rows(container_names):
    try:
        completed = subprocess.run(['docker', 'stats', '--no-stream', '--format', '{{json .}}', *container_names],
                                   capture_output=True, text=True, timeout=STATS_TIMEOUT_SECONDS, check=False)
    except subprocess.TimeoutExpired:
        raise ResourceSampleError('docker stats timed out') from None
    except OSError:
        raise ResourceSampleError('docker stats unavailable') from None
    if completed.returncode != 0:
        raise ResourceSampleError('docker stats failed')
    try:
        return [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
    except ValueError:
        raise ResourceSampleError('unparseable docker stats output') from None


def read_sample(stack):
    names = {role: owned(stack, role) for role in ROLES}
    by_role = {}
    for row in _stats_rows(names.values()):
        if not isinstance(row, dict):
            raise ResourceSampleError('unexpected stats row')
        role = next((r for r in ROLES if row.get('Name') == names[r]), None)
        if role is None or role in by_role:
            raise ResourceSampleError('foreign or duplicate service row')
        by_role[role] = _record(row)
    if len(by_role) != len(ROLES):
        raise ResourceSampleError('incomplete service rows')
    return {role: by_role[role] for role in ROLES}
