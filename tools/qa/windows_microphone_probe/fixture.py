"""Owned two-peer fixture. Only an explicit Windows run can use the physical input."""
import hashlib
import json
import math
import os
import shutil
import socket
import ssl
import struct
import subprocess
import wave
from pathlib import Path


def validate_mode(mode, host):
    if mode == 'peers-only':
        return False
    if mode != 'controlled-mic' or host != 'nt':
        raise ValueError('Controlled input requires an explicit Windows lab')
    return True


def create_tones(work):
    paths = []
    for hz in (440, 660):
        path = work / f'tone-{hz}.wav'
        with wave.open(str(path), 'wb') as tone:
            tone.setparams((1, 2, 48000, 0, 'NONE', 'not compressed'))
            tone.writeframes(b''.join(struct.pack('<h', int(6000 * math.sin(2 * math.pi * hz * n / 48000)))
                                      for n in range(48000)))
        paths.append(path)
    return paths


def measurements(stdout, engine):
    """Accept only aggregate counters printed by the named native integration test."""
    test = None
    passed = False
    windows = []
    fields = {'rate', 'blocks', 'before', 'after', 'nonzero', 'invalid', 'excess', 'rms'}
    for line in stdout.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if not isinstance(event, dict):
            continue
        if event.get('type') == 'testStart':
            item = event.get('test', {})
            if item.get('name') == 'Windows microphone post-gain boundary on three live tracks':
                test = item['id']
                passed = False
                windows = []
        if test is None or event.get('testID') != test:
            continue
        if event.get('type') == 'testDone':
            passed = (event.get('result') == 'success' and event.get('skipped') is False
                      and not event.get('hidden'))
        if event.get('type') != 'print':
            continue
        try:
            data = json.loads(event.get('message', ''))
        except (ValueError, TypeError):
            continue
        if not isinstance(data, dict) or data.get('engine') != engine:
            continue
        rows = data.get('meters')
        if not isinstance(rows, list) or len(rows) != 3:
            raise RuntimeError('Expected three microphones')
        for index, row in enumerate(rows):
            if (not isinstance(row, dict) or set(row) != fields
                    or any(type(n) not in (int, float) or not math.isfinite(n) or n < 0 for n in row.values())
                    or row['invalid'] or row['excess'] or row['blocks'] < 100
                    or min(row['before'], row['after']) < 5
                    or (row['nonzero'] == 0) != (index == 0 and data.get('gain') == 0)):
                raise RuntimeError('Invalid microphone statistics')
        windows.append(dict(gain=data.get('gain'), meters=rows))
    if not passed or [w['gain'] for w in windows] != [100, 0, 100]:
        raise RuntimeError('Missing Windows gain measurements')
    return windows


def run_windows(work, password, room, engine):
    if os.name != 'nt' or engine not in ('rnnoise', 'deepfilter'):
        raise ValueError('Expected Windows and supported engine')
    flutter = shutil.which('flutter')
    if not flutter:
        raise RuntimeError('Missing Flutter SDK')
    # Trust only the leaf served by this disposable loopback stack.
    with socket.create_connection(('127.0.0.1', 4810), timeout=5) as plain:
        with ssl._create_unverified_context().wrap_socket(plain, server_hostname='localhost') as secure:
            pin = hashlib.sha256(secure.getpeercert(binary_form=True)).hexdigest()
    defines = work / 'controlled.json'
    values = dict(QA_API_BASE='https://localhost:4810/api/v1', QA_CERT_SHA256=pin,
                  QA_PASSWORD=password, QA_PAIR_CHANNEL_ID=room, QA_ENGINE=engine, QA_CONTROLLED_MIC=True)
    with defines.open('x', encoding='utf-8') as stream:
        json.dump(values, stream)
    try:
        # Capture diagnostics privately. Never echo test stdout or compile-time defines.
        result = subprocess.run(
            [flutter, 'test', '--no-pub', '-d', 'windows', '--reporter', 'json',
             '--dart-define-from-file=' + str(defines),
             'integration_test/windows_microphone_probe/controlled_signal_test.dart'],
            cwd=Path(__file__).resolve().parents[3] / 'clients/flutter',
            env=dict(os.environ, BOOHTA_MICROPHONE_PROBE='1'), capture_output=True,
        )
        if result.returncode:
            raise RuntimeError('Windows controlled input test failed')
        return measurements(result.stdout, engine)
    finally:
        defines.unlink(missing_ok=True)
