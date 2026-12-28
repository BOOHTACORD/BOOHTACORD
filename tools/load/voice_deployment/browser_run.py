"""Execute the bounded Chromium voice actor driver with private inputs."""
import json
import os
import subprocess
from contextlib import nullcontext
from dataclasses import asdict
from pathlib import Path

from .browser_failure import BrowserFailure
from .observations import latency, reconnect
from .plan import ROOM_COUNT, SINGLE_ROOM_PROFILE, ACTORS_PER_ROOM

ORIGIN = 'https://localhost:4810'


def generator_usage(sample, continuous, elapsed):
    required = {'interval_ms', 'node_cpu_ms', 'node_rss_end_bytes', 'chromium_processes_end',
                'rtp_actors', 'rtp_tx_bytes', 'rtp_rx_bytes', 'chromium_processes_start',
                'chromium_matched', 'chromium_matched_cpu_ms'}
    optional = {'chromium_cpu_ms', 'chromium_rss_end_bytes', 'chromium_fds_end'}
    if not isinstance(sample, dict) or set(sample) != required | optional:
        raise RuntimeError('invalid-generator-shape')
    for key, value in sample.items():
        if key in optional and value is None:
            continue
        if type(value) is not int or value < 0 or (value == 0 and key != 'chromium_matched' and not key.endswith('_cpu_ms')):
            raise RuntimeError('invalid-generator-sample')
    start, end = sample['chromium_processes_start'], sample['chromium_processes_end']
    matched = sample['chromium_matched']
    total = sample['chromium_matched_cpu_ms'] if matched == start == end else None
    if matched > min(start, end) or total != sample['chromium_cpu_ms']:
        raise RuntimeError('invalid-generator-cpu')
    if sample['rtp_actors'] != continuous or sample['interval_ms'] < elapsed:
        raise RuntimeError('invalid-generator-window')
    return sample


def run_browser(directory, dataset, plan, with_activity, with_reconnect, stack):
    count = len(plan.actor_ordinals)
    single_room = plan.profile == SINGLE_ROOM_PROFILE
    rooms = 1 if single_room else ROOM_COUNT
    if len(plan.rooms) != rooms or (single_room and count != ACTORS_PER_ROOM):
        raise RuntimeError('invalid-room-profile')
    measure_resources = count > 10
    manifest = {
        'directory': directory,
        'actors': dataset['Accounts'],
        'singleRoom': single_room,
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
    expected = dict(actors=count, rooms=rooms, sendersAdvancing=rooms,
                    listenersAdvancing=count - rooms - int(with_reconnect))
    if with_activity:
        expected.update(textMessages=rooms, dmMessages=rooms)
    if any(type(data.get(name)) is not int or data[name] != value for name, value in expected.items()):
        raise RuntimeError('invalid-media-count')
    elapsed = data.get('elapsedMs')
    if type(elapsed) is not int or not manifest['windowMs'] <= elapsed <= 65000:
        raise RuntimeError('invalid-media-window')
    if with_reconnect:
        expected.update(reconnect(data.get('recovery'), elapsed))
    if resources:
        expected.update(resources.measurements(data, elapsed))
    expected.update(latency(data, count, with_activity, rooms))
    expected['generator'] = generator_usage(data.get('generator'), count - int(with_reconnect), elapsed)
    retries = []
    for line in proc.stderr.splitlines():
        if line.startswith('voice-login-backoff-ms='):
            raw = line.removeprefix('voice-login-backoff-ms=')
            if raw.isdigit() and 1000 <= int(raw) <= 300000:
                retries.append(int(raw))
    return dict(**expected, elapsed_ms=elapsed, login_backoffs_ms=retries)
