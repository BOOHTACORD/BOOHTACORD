"""Record observations from the owned L09 containers without touching host services."""
import json
import re
import subprocess
import threading
import time
from contextlib import contextmanager

from .lab import docker

STATS = ('stats', '--no-stream', '--format', '{{json .}}')
FIELDS = ('CPUPerc', 'MemUsage', 'NetIO', 'PIDs')
STATS_TIMEOUT = 8


def sample_resources(lab, stop):
    """Return one complete reading; only a stats timeout is retried, once, unless stop is set."""
    owned = [(service.container, role) for role, service in lab.services.items()]
    if not owned or any(not re.fullmatch(r'[0-9a-f]{64}', key) for key, _ in owned):
        return {'sampleError': 'InvalidContainerSet'}
    roles = {key[:12]: role for key, role in owned}
    if len(roles) != len(owned):
        return {'sampleError': 'AmbiguousContainerSet'}
    containers = tuple(key for key, _ in owned)
    started = time.monotonic()
    retry = {}
    for attempt in range(2):
        try:
            details = docker(*STATS, *containers, timeout=STATS_TIMEOUT)
            return {**retry, 'containers': _observations(roles, details)}
        except subprocess.TimeoutExpired as error:
            if stop.is_set() or attempt == 1:
                return {**retry, 'sampleError': type(error).__name__}
            retry = {'retryAfter': type(error).__name__,
                     'retryDelaySeconds': round(time.monotonic() - started, 3)}
        except (subprocess.SubprocessError, OSError, ValueError, KeyError) as error:
            return {**retry, 'sampleError': type(error).__name__}


def _observations(roles, details):
    observed = {}
    for line in details.splitlines():
        item = json.loads(line)
        if not isinstance(item, dict) or not isinstance(item.get('ID'), str):
            raise ValueError('invalid observation')
        role = roles[item['ID']]
        if role in observed:
            raise ValueError('duplicate container observation')
        if not all(isinstance(item.get(name), str) and item[name].strip() for name in FIELDS):
            raise ValueError('invalid resource values')
        observed[role] = {name: item[name] for name in FIELDS}
    if set(observed) != set(roles.values()):
        raise ValueError('incomplete container observation')
    return observed


@contextmanager
def watch_resources(lab, path):
    stop = threading.Event()
    started = time.monotonic()

    def collect(report):
        while not stop.is_set():
            row = {'elapsedSeconds': round(time.monotonic() - started, 3)}
            row.update(sample_resources(lab, stop))
            report.write(json.dumps(row) + '\n')
            report.flush()
            stop.wait(10)

    with path.open('w', encoding='utf-8') as report:
        sampler = threading.Thread(target=collect, args=(report,), daemon=True)
        sampler.start()
        try:
            yield
        finally:
            stop.set()
            sampler.join()
