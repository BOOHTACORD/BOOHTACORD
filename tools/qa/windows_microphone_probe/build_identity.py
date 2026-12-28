"""Identify the Windows debug package independently of the Web/API checkout."""
import configparser
import hashlib
import re
from zipfile import ZipFile

FILES = (
    'boohtacord_desktop.exe', 'data/flutter_assets/kernel_blob.bin',
    'flutter_webrtc_plugin.dll', 'livekit_client_plugin.dll', 'libwebrtc.dll',
    'boohta_deepfilter.dll', 'boohta_deepfilter_model.tar.gz',
)


def digest(stream):
    sha = hashlib.sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b''):
        sha.update(chunk)
    return sha.hexdigest()


def expected_sdk(app):
    vendor = app / 'packages/flutter_webrtc/third_party'
    pin = configparser.ConfigParser(interpolation=None)
    pin.read(vendor / 'libwebrtc_version.ini', encoding='utf-8')
    config = pin['libwebrtc']
    version = config.get('windows_x64_binary_version') or config.get('windows_binary_version', '')
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]*', version):
        raise RuntimeError('Invalid Windows SDK version')
    archive = vendor / 'downloads' / version / 'libwebrtc-win-x64-release.zip'
    with archive.open('rb') as raw:
        if digest(raw) != config['windows_sha256']:
            raise RuntimeError('Windows SDK archive differs from the x64 pin')
        raw.seek(0)
        with ZipFile(raw) as sdk:
            members = [p for p in sdk.namelist() if p.endswith('/lib/libwebrtc.dll')]
            if len(members) != 1:
                raise RuntimeError('Expected exactly one SDK library')
            with sdk.open(members[0]) as dll:
                return dict(version=version, archive=config['windows_sha256'], dll=digest(dll))


def capture_identity(app, sdk, observed):
    if not isinstance(observed, dict) or set(observed) != set(FILES):
        raise RuntimeError('Missing or unexpected Windows build evidence')
    root = app / 'build/windows/x64/runner/Debug'
    files = {}
    for name in FILES:
        with (root / name).open('rb') as stream:
            files[name] = digest(stream)
    if files != observed or files['libwebrtc.dll'] != sdk['dll']:
        raise RuntimeError('Windows probe build or SDK changed')
    return dict(target='windows-x64-debug', sdk=sdk, files=files)
