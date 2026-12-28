"""Describe the local Docker engine and configured limits, never container environments."""
import re
import subprocess

from tools.load.guard.ownership import owned

from .resources import ROLES

FORMAT = ('{{.Image}} {{.HostConfig.NanoCpus}} {{.HostConfig.CpuPeriod}} '
          '{{.HostConfig.CpuQuota}} {{.HostConfig.Memory}} '
          '{{json .HostConfig.PidsLimit}} {{json .HostConfig.CpusetCpus}}')


def _read(*args):
    try:
        return subprocess.run(['docker', *args], capture_output=True, check=True,
                              timeout=10, text=True).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        raise RuntimeError('environment-unavailable') from None


def _limits(name):
    row = _read('inspect', '--type', 'container', '--format', FORMAT, name)
    match = re.fullmatch(r'(sha256:[0-9a-f]{64}) (\d+) (\d+) (-1|\d+) (\d+) '
                         r'(null|-1|\d+) "([0-9,-]*)"', row)
    if not match:
        raise RuntimeError('invalid-service-limits')
    image, nano, period, quota, memory, pids, cpus = match.groups()
    return dict(image=image, nano_cpus=int(nano), cpu_period_us=int(period),
                cpu_quota_us=int(quota), memory_bytes=int(memory), cpuset=cpus,
                pids_limit=None if pids == 'null' else int(pids))


def describe(stack):
    names = {role: owned(stack, role) for role in ROLES}
    engine = _read('info', '--format', '{{.NCPU}} {{.MemTotal}}')
    if not re.fullmatch(r'[1-9]\d* [1-9]\d*', engine):
        raise RuntimeError('invalid-engine-limits')
    cpus, memory = map(int, engine.split())
    return dict(engine_cpus=cpus, engine_memory_bytes=memory,
                services={role: _limits(name) for role, name in names.items()})
