"""Build a single revision without silently removing rollout or signing policy."""
from copy import deepcopy
from tools.release.client_updates.catalog import validate

PATH = 'deploy/client-updates/catalog.json'
ARCHES = {'web': ('any',), 'macos': ('arm64', 'x64'), 'android': ('arm64', 'armv7', 'x64')}
REPO = 'BOOHTACORD/BOOHTACORD'
FIELDS = ('release_id', 'release_order', 'version', 'native_build')


def entry(doc, platform, arch):
    distribution = 'browser' if platform == 'web' else 'direct'
    row, = [e for e in doc['entries'] if (e['platform'], e['arch'], e['channel'], e['distribution'])
            == (platform, arch, 'stable', distribution)]
    return row


def promote(row, build, now):
    platform = row['platform']
    current = row['target']
    if row['state'] != 'published':
        raise ValueError('Explicit approval required for withdrawn selector ' + platform)
    identity = {key: build[key] for key in FIELDS}
    version = identity['version']
    if platform == 'web':
        url = 'https://github.com/' + REPO + '/commits/master/clients/web'
        action = {'kind': 'reload', 'url': None}
    else:
        url = f'https://github.com/{REPO}/releases/tag/{platform}-v{version}'
        action = {'kind': 'open_download_page', 'url': url}
    if all(current[k] == v for k, v in identity.items()):
        if current['action'] != action:
            raise ValueError('Unexpected release action for ' + platform)
        return
    if current.get('install_artifact') or current.get('expires_at'):
        raise ValueError('Use the dedicated signed or time-limited promotion procedure')
    if identity['release_order'] <= current['release_order'] or identity['release_id'] == current['release_id']:
        raise ValueError('Release order regression or identity reuse for ' + platform)
    current.update(identity, action=action, release_notes_url=url,
                   summary=f'BOOHTACORD {platform} {version}', published_at=build.get('published_at', now))


def update(document, web, native, now):
    if (web['distribution'], web['channel'], web['arch']) != ('browser', 'stable', 'any'):
        raise ValueError('Unexpected web selector')
    result = deepcopy(document)
    for platform, build in [('web', web), *native.items()]:
        if platform not in ARCHES or platform == 'web' and build is not web:
            raise ValueError('Unsupported promotion selector')
        for arch in ARCHES[platform]:
            promote(entry(result, platform, arch), build, now)
    if result != document:
        result['catalog_revision'] += 1
    return validate(result)
