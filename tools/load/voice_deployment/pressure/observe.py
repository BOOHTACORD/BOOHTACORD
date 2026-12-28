"""Bounded read-only companion for one local voice diagnostic, writing aggregate JSONL."""
import argparse
import json
import subprocess
import time

from tools.load.guard.ownership import validate_identity
from tools.qa.client_lifecycle.services import LABEL, local_docker
from .linux import sample, scope


ROLES = ('api', 'db', 'sfu', 'egress')
FORMAT = ('{{.Id}} {{.State.Pid}} {{.HostConfig.NetworkMode}} '
          '{{index .Config.Labels "' + LABEL + '"}} {{.Image}}')


def identify(owner):
    validate_identity(owner, 'qa', 'https://localhost:4810')
    local_docker()
    targets = {}
    for role in ROLES:
        line = subprocess.check_output(
            ['docker', 'inspect', '--type', 'container', '--format', FORMAT, owner + '-' + role],
            timeout=8, text=True, stderr=subprocess.DEVNULL)
        identity, pid, network, label, image = line.split()
        if network != owner or label != owner or not pid.isdecimal() or int(pid) < 1:
            raise ValueError('foreign-diagnostic')
        scope(int(pid), identity)
        targets[role] = (int(pid), identity, image)
    return targets


def monotonic_ms():
    return time.monotonic_ns() // 1_000_000


def observe(owner, seconds):
    targets = identify(owner)
    print(json.dumps(dict(images={k: v[2] for k, v in targets.items()})), flush=True)
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        start = monotonic_ms()
        try:
            rows = {k: sample(pid, identity) for k, (pid, identity, _) in targets.items()}
        except (FileNotFoundError, ProcessLookupError):
            # Child processes can exit during sampling. Never publish a partial row.
            if any(not alive(pid, identity) for pid, identity, _ in targets.values()):
                print(json.dumps(dict(stop='service-exited', at_ms=monotonic_ms())), flush=True)
                return
            print(json.dumps(dict(gap='process-churn', at_ms=monotonic_ms())), flush=True)
        else:
            print(json.dumps(dict(start_ms=start, end_ms=monotonic_ms(), services=rows)), flush=True)
        time.sleep(3)
    print(json.dumps(dict(stop='deadline', at_ms=monotonic_ms())), flush=True)


def alive(pid, identity):
    try:
        scope(pid, identity)
        return True
    except (FileNotFoundError, ProcessLookupError):
        return False


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--owner', required=True)
    parser.add_argument('--seconds', required=True, type=int)
    args = parser.parse_args()
    if not 1 <= args.seconds <= 2400:
        parser.error('expected 1..2400 seconds')
    try:
        observe(args.owner, args.seconds)
    except (OSError, ValueError, KeyError, IndexError, subprocess.SubprocessError):
        raise SystemExit('service-pressure-unavailable') from None
