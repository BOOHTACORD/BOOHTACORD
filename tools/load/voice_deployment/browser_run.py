"""Execute the bounded Chromium voice actor driver with private inputs."""
import json
import os
import subprocess
from contextlib import nullcontext
from dataclasses import asdict
from pathlib import Path

from .browser_failure import BrowserFailure

ORIGIN = 'https://localhost:4810'


def run_browser(directory, dataset, plan, with_activity, with_reconnect, stack):
    count = len(plan.actor_ordinals)
    measure_resources = count > 10
    manifest = {
        'directory': directory,
        'actors': dataset['Accounts'],
        'roomIds': dataset['Voice'],
        'rooms': [asdict(room) for room in plan.rooms],
        'windowMs': 30000 if measure_resources else 5000,
    }
    if with_activity:
        manifest['activity'] = dict(textId=dataset['Text'], text_subjects=plan.text_subjects,
                                    dm_subjects=plan.dm_subjects)
    if with_reconnect:
        manifest['reconnectOrdinal'] = plan.reconnect_viewer_ordinal
    sampler = nullcontext()
    if measure_resources:
        from .resource_window import ResourceWindow
        sampler = ResourceWindow(stack, Path(directory) / 'joined.count')
    with sampler as resources:
        script = Path(__file__).with_name('actors.mjs')
        proc = subprocess.run(
            ['node', str(script)], input=json.dumps(manifest), capture_output=True,
            encoding='utf-8', timeout=max(200, count * 18 + 330),
            env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
        )
    if proc.returncode:
        raise BrowserFailure(proc.stderr)
    data = json.loads(proc.stdout)
    expected = dict(actors=count, rooms=5, sendersAdvancing=5,
                    listenersAdvancing=count - 5 - int(with_reconnect))
    if with_activity:
        expected.update(textMessages=5, dmMessages=5)
    if any(type(data.get(name)) is not int or data[name] != value for name, value in expected.items()):
        raise RuntimeError('invalid-media-count')
    if with_reconnect:
        recovery = data.get('recovery')
        if not isinstance(recovery, dict) or recovery.get('audioResumed') is not True:
            raise RuntimeError('invalid-reconnect-proof')
        reconnect_ms = recovery.get('reconnectMs')
        if type(reconnect_ms) is not int or not 1 <= reconnect_ms <= 60000:
            raise RuntimeError('invalid-reconnect-duration')
        expected.update(reconnect_ms=reconnect_ms)
    elapsed = data.get('elapsedMs')
    if type(elapsed) is not int or not manifest['windowMs'] <= elapsed <= 65000:
        raise RuntimeError('invalid-media-window')
    if resources:
        start, end = data.get('windowStartMs'), data.get('windowEndMs')
        if type(start) is not int or type(end) is not int or abs(end - start - elapsed) > 1000:
            raise RuntimeError('invalid-resource-window')
        expected.update(resource_samples=resources.measurements(start, end))
    retries = []
    for line in proc.stderr.splitlines():
        if line.startswith('voice-login-backoff-ms='):
            raw = line.removeprefix('voice-login-backoff-ms=')
            if raw.isdigit() and 1000 <= int(raw) <= 300000:
                retries.append(int(raw))
    return dict(**expected, elapsed_ms=elapsed, login_backoffs_ms=retries)
