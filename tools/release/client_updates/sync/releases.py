"""Verify stable native listings against the immutable tag and manifest bytes."""
import hashlib
import json
import re
from urllib.request import urlopen

from .plan import REPO

API = 'https://api.github.com/repos/' + REPO
APPS = {'macos': 'ru.boohtacord.boohtacordDesktop', 'android': 'ru.boohtacord.app'}
ABIS = {'macos': ['arm64', 'x86_64'], 'android': ['arm64-v8a', 'armeabi-v7a', 'x86_64']}


def require(ok):
    if not ok:
        raise ValueError('Unverified public release, tag, digest or architecture')


def latest(releases, platform):
    candidates = {}
    for r in releases:
        match = re.fullmatch(platform + r'-v(\d+)\.(\d+)\.(\d+)', r['tag_name'])
        if match and not r['draft'] and not r['prerelease'] and r['published_at']:
            candidates[tuple(map(int, match.groups()))] = r
    return candidates[max(candidates)]


def verify(platform, release, raw, sha):
    assets = {x['name']: x for x in release['assets'] if x['state'] == 'uploaded'}
    manifest = assets['artifact-manifest.json']
    require(manifest['size'] == len(raw) and manifest['digest'] == 'sha256:' + hashlib.sha256(raw).hexdigest())
    data = json.loads(raw)
    version, build = data['version'].split('+')
    tag = platform + '-v' + version
    require(not release['draft'] and not release['prerelease'] and release['tag_name'] == tag
            and re.fullmatch(r'\d+\.\d+\.\d+', version) and build.isdigit()
            and data['source_revision'] == sha and re.fullmatch('[a-f0-9]{40}', sha)
            and data['source_dirty'] is False and data['schema_version'] == 1
            and data['platform'] == platform and data['application_id'] == APPS[platform]
            and sorted(data['architectures']) == sorted(ABIS[platform])
            and data['release_id'] == f"{platform}-direct-stable-r{data['release_order']}")
    suffixes = ['.zip']
    if platform == 'android':
        require(data['signing']['status'] == 'signed')
        suffixes = ['-' + abi + '.apk' for abi in ABIS[platform]]
    for suffix in suffixes:
        name = 'BOOHTACORD-' + tag + suffix
        blob, item = assets[name], data['files'][name]
        require(blob['size'] == item['bytes'] > 0 and re.fullmatch('[a-f0-9]{64}', item['sha256'])
                and blob['digest'] == 'sha256:' + item['sha256'])
    return dict(version=version, native_build=build, release_id=data['release_id'],
                release_order=data['release_order'], published_at=release['published_at'])


def fetch(url, limit=8_000_000):
    with urlopen(url, timeout=30) as response:
        raw = response.read(limit + 1)
    require(len(raw) <= limit)
    return raw


def published():
    releases = []
    for page in range(1, 6):
        rows = json.loads(fetch(f'{API}/releases?per_page=100&page={page}'))
        releases.extend(rows)
        if len(rows) < 100:
            break
    results = {}
    for platform in APPS:
        release = latest(releases, platform)
        tag = release['tag_name']
        ref = json.loads(fetch(f'{API}/git/ref/tags/{tag}'))['object']
        require(ref['type'] == 'commit')
        raw = fetch(f'https://github.com/{REPO}/releases/download/{tag}/artifact-manifest.json', 262144)
        results[platform] = verify(platform, release, raw, ref['sha'])
    win = latest(releases, 'windows')
    require(any(a['name'] == 'boohtacord_desktop-stable-Setup.exe' and a['state'] == 'uploaded'
                and a['size'] > 0 for a in win['assets']))
    return results, win['tag_name']
