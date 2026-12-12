"""Pause the QA Tempo container and verify the collector keeps retrying exports."""
import re
import subprocess
import time
from datetime import datetime, timezone

from tools.qa.client_lifecycle.services import LABEL


def docker(*args, timeout=20, merge=False):
    try:
        result = subprocess.run(('docker',) + args, text=True, timeout=timeout, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT if merge else subprocess.PIPE)
    except (subprocess.TimeoutExpired, OSError, UnicodeDecodeError):
        raise RuntimeError('docker command failed') from None
    if result.returncode:
        raise RuntimeError('docker command failed')
    return result.stdout.strip()


def wait_for_marker(path, seconds, process):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if path.is_file():
            return
        if process.poll() is not None:
            raise RuntimeError('chromium runner exited')
        time.sleep(0.2)
    raise RuntimeError('marker wait timed out')


def collector_retry_seen(name, since):
    deadline = time.monotonic() + 10
    while (remaining := deadline - time.monotonic()) > 0:
        logs = docker('logs', '--since', since, name, merge=True, timeout=remaining)
        if any('otlphttp/tempo' in line and ('Will retry the request after interval' in line
                                             or 'Exporting failed. Will retry' in line)
               for line in logs.splitlines()):
            return True
        time.sleep(min(1, max(0, deadline - time.monotonic())))
    return False


def owned_container(stack, role):
    name = stack.owner + '-' + role
    if ('container', name) not in stack.resources:
        raise RuntimeError('container not in this fixture')
    identifier = docker('inspect', '-f', '{{.Id}}', name)
    if not re.fullmatch('[a-f0-9]{64}', identifier):
        raise RuntimeError('invalid container id')
    owner = docker('inspect', '-f', '{{index .Config.Labels "' + LABEL + '"}}', identifier)
    if owner != stack.owner:
        raise RuntimeError('container owner mismatch')
    return identifier


def state(identifier):
    return docker('inspect', '-f', '{{.State.Running}}/{{.State.Paused}}', identifier)


def during_tempo_outage(stack, synchronization, process):
    wait_for_marker(synchronization / 'cut', 85, process)
    tempo = owned_container(stack, 'tempo')
    collector = owned_container(stack, 'collector')
    if state(tempo) != 'true/false' or state(collector) != 'true/false':
        raise RuntimeError('fixture containers must be running')
    try:
        # Preserve subsecond precision so an earlier retry cannot satisfy the check.
        since = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
        docker('pause', tempo)
        if state(tempo) != 'true/true':
            raise RuntimeError('tempo pause not observed')
        (synchronization / 'paused').touch(exist_ok=False)
        wait_for_marker(synchronization / 'accepted', 90, process)
        if state(tempo) != 'true/true':
            raise RuntimeError('tempo no longer paused')
        if not collector_retry_seen(collector, since):
            raise RuntimeError('collector retry not observed')
    finally:
        if state(tempo) == 'true/true':
            docker('unpause', tempo)
        if state(tempo) != 'true/false':
            raise RuntimeError('tempo unpause failed')
    (synchronization / 'restored').touch(exist_ok=False)
