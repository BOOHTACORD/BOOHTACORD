"""One fixed Windows release, one existing publisher root, no signing authority."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import zipfile

from tools.release.desktop_updates.verify import authenticate

ROOT = Path(__file__).resolve().parents[3]
PUBLIC = ROOT / 'clients/flutter/assets/updates/publisher.pub'
REPO = 'BOOHTACORD/BOOHTACORD'


def installer_name(version):
    return f'boohtacord_desktop-{version}-stable-full.nupkg'


def supported(target):
    # The installed 78 -> 79 transition is covered by the original #337 gate.
    return (int(target['native_build']) >= 78 or target['release_order'] >= 57
            or tuple(map(int, target['version'].split('.'))) >= (1, 0, 43))


def payload(target, size, digest, expires_at):
    if (type(size) is not int or not 0 < size <= 95_000_000
            or not isinstance(digest, str) or not re.fullmatch('[a-f0-9]{64}', digest)
            or not isinstance(expires_at, str)
            or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z', expires_at)
            or datetime.fromisoformat(expires_at) <= datetime.now(timezone.utc)):
        raise ValueError('Invalid package digest, size or expired publisher metadata')
    version = target['version']
    if (not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', version) or len(version) > 32
            or not re.fullmatch('[1-9][0-9]{0,15}', target['native_build'])
            or target['release_id'] != f"windows-direct-stable-r{target['release_order']}"):
        raise ValueError('Invalid Windows release identity')
    return {
        **{key: target[key] for key in ('version', 'release_id', 'release_order', 'native_build')},
        'schema_version': 1, 'application_family': 'boohtacord', 'package_id': 'boohtacord_desktop',
        'platform': 'windows', 'distribution': 'direct', 'channel': 'stable', 'arch': 'x64',
        'package_type': 'velopack_nupkg', 'size': size, 'sha256': digest,
        'download_url': f'https://github.com/{REPO}/releases/download/windows-v{version}/{installer_name(version)}',
        'min_os_version': '10.0', 'min_api_version': 1, 'min_updater_version': 1, 'expires_at': expires_at,
    }


def authenticated(target):
    envelope = target.get('install_artifact')
    if not isinstance(envelope, dict):
        raise ValueError('A publisher-signed Windows install_artifact is required')
    value = authenticate(envelope, PUBLIC)
    expected = payload(target, value.get('size'), value.get('sha256'), value.get('expires_at'))
    # Compare JSON types too. Python alone equates True, 1 and 1.0.
    if json.dumps(value, sort_keys=True) != json.dumps(expected, sort_keys=True):
        raise ValueError('Signed Windows payload differs from selected package identity')
    return expected


def published(release, value):
    url = value['download_url']
    matches = [row for row in release['assets'] if row.get('browser_download_url') == url]
    page = f"https://github.com/{REPO}/releases/tag/windows-v{value['version']}"
    if (release.get('html_url') != page or release.get('tag_name') != 'windows-v' + value['version']
            or len(matches) != 1 or matches[0]['name'] != installer_name(value['version'])
            or matches[0]['state'] != 'uploaded' or matches[0]['size'] != value['size']
            or matches[0]['digest'] != 'sha256:' + value['sha256']):
        raise ValueError('Published full NUPKG differs from signed asset identity, size or digest')


def check_package(path, value):
    if (path.is_symlink() or not path.is_file() or path.name != installer_name(value['version'])
            or path.stat().st_size != value['size']):
        raise ValueError('Missing or mismatched Windows package size or name')
    with path.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != value['sha256']:
            raise ValueError('Windows package digest mismatch')
    # Never extract or execute the installer. Read only the bounded public root.
    with zipfile.ZipFile(path) as archive:
        roots = [item for item in archive.infolist() if re.fullmatch(
            r'lib/[A-Za-z0-9._-]+/data/flutter_assets/assets/updates/publisher\.pub',
            item.filename, re.IGNORECASE)]
        if (len(roots) != 1 or roots[0].file_size > 512
                or archive.read(roots[0]).splitlines() != PUBLIC.read_bytes().splitlines()):
            raise ValueError('Windows package publisher root mismatch')
