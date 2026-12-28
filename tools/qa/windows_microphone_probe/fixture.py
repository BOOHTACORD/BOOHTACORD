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

from tools.load.roster_matrix.source import source_identity
from .build_identity import capture_identity, expected_sdk
from .measurements import measurements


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


def run_windows(work, password, room, engine):
    if os.name != 'nt' or engine not in ('rnnoise', 'deepfilter'):
        raise ValueError('Expected Windows and supported engine')
    repo = Path(__file__).resolve().parents[3]
    app = repo / 'clients/flutter'
    source = source_identity(repo, allow_dirty_smoke=True)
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
            cwd=app,
            env=dict(os.environ, BOOHTA_MICROPHONE_PROBE='1'), capture_output=True,
        )
        if result.returncode:
            raise RuntimeError('Windows controlled input test failed')
        windows, observed = measurements(result.stdout, engine)
        identity = capture_identity(app, expected_sdk(app), observed)
        if source != source_identity(repo, allow_dirty_smoke=True):
            raise RuntimeError('Native checkout changed')
        return windows, dict(identity, revision=source[0], clean=source[1])
    finally:
        defines.unlink(missing_ok=True)
