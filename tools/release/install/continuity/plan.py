"""Use only authenticated release inputs to decide whether infrastructure may stay."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from tools.release.archive.extract import extract
from tools.release.bundle.files import sha256
from tools.release.bundle.manifest import require
from ..rollout_control import inventory
from .room_service import RoomService


def topology(root):
    deploy = root / 'deploy'
    return {path.relative_to(deploy): sha256(path) for path in deploy.rglob('*')
            if path.is_file() and path != deploy / 'client-updates/catalog.json'}


def compatible(current, target, directory=None):
    if not inventory(current) or inventory(current) != inventory(target):
        return False
    old = current['compatibility'].get('topology_sha256')
    if old and old == target['compatibility'].get('topology_sha256'):
        return True
    if not old or not target['compatibility'].get('topology_sha256') or directory is None:
        return False
    # The signed topology digest includes the frequently updated public client catalog.
    archive = directory.parent / current['source_revision'] / 'runtime.tar.gz'
    require(sha256(archive) == current['files']['runtime.tar.gz']['sha256'],
            'Previous signed runtime checksum differs')
    with TemporaryDirectory() as tmp:
        previous = Path(tmp) / 'runtime'
        extract(archive, previous, max_bytes=100_000_000)
        files = topology(previous)
        return bool(files) and files == topology(directory)


def running(docker, name):
    ids = docker('ps', '-q', '--filter', 'label=com.docker.compose.project=voice-platform',
                 '--filter', 'label=com.docker.compose.service=' + name)
    require(len(ids.splitlines()) == 1, 'Expected one running ' + name)
    row, = json.loads(docker('inspect', ids))
    require(row['State']['Running'] and row['State'].get('Health', {}).get('Status', 'healthy') == 'healthy',
            'Unhealthy voice dependency')
    return row


def endpoint(docker):
    row = running(docker, 'livekit')
    network = row['NetworkSettings']['Networks']['voice-platform_private']
    env = dict(item.split('=', 1) for item in row['Config']['Env'])
    return RoomService(network['IPAddress'], env['LIVEKIT_API_KEY'], env['LIVEKIT_API_SECRET'])


def preserved(docker, configuration):
    result = {}
    require(configuration['name'] == 'voice-platform', 'Unexpected Compose project')
    for name in ('livekit', 'proxy', 'redis', 'postgres', 'egress'):
        expected = configuration['services'][name]
        row = running(docker, name)
        actual = row['Config']
        require(actual['Image'] == expected['image'], 'Infrastructure image changed')
        env = dict(item.split('=', 1) for item in actual['Env'])
        require(all(env.get(k) == v for k, v in expected.get('environment', {}).items()),
                'Infrastructure environment changed')
        private = row['NetworkSettings']['Networks']['voice-platform_private']
        if name == 'livekit':
            require('livekit' in private['Aliases'], 'LiveKit alias repair requires maintenance')
        if name == 'proxy':
            require(private['IPAddress'] == expected['networks']['private']['ipv4_address'],
                    'Private proxy address changed')
        for volume in expected.get('volumes', []):
            if volume['type'] == 'bind':
                mount, = [v for v in row['Mounts'] if v['Destination'] == volume['target']]
                require(not mount['RW'] and mount['Type'] == 'bind'
                        and sha256(Path(mount['Source'])) == sha256(Path(volume['source'])),
                        'Infrastructure bind differs from signed input')
        result[name] = (row['Id'], row['State']['StartedAt'], row['RestartCount'])
    return result
