"""Prepare the exact public payload for independent owner review and signing."""
import argparse
import json
from pathlib import Path
import re

from tools.release.client_updates.windows_release_verification import verify_release
from . import signed
from .release_proof import fingerprint


def request(directory, tag, expires_at):
    release = json.loads((directory / 'release.json').read_bytes())
    if not re.fullmatch(r'windows-v[0-9]+\.[0-9]+\.[0-9]+', tag) or release['tag_name'] != tag:
        raise ValueError('Selected tag differs from release')
    fingerprint(release)
    target = verify_release(release, directory / f'BOOHTACORD-{tag}-x64.zip',
                            directory / 'artifact-manifest.json', directory / 'SHA256SUMS', signed.REPO)
    name = signed.installer_name(target['version'])
    rows = [asset for asset in release['assets'] if asset['name'] == name]
    if len(rows) != 1:
        raise ValueError('Expected one published Windows full NUPKG')
    asset = rows[0]
    value = signed.payload(target, asset['size'], asset['digest'].removeprefix('sha256:'), expires_at)
    signed.published(release, value)
    signed.check_package(directory / name, value)
    return value


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--directory', type=Path, required=True)
    parser.add_argument('--tag', required=True)
    parser.add_argument('--expires-at', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    value = request(args.directory, args.tag, args.expires_at)
    with args.output.open('x', encoding='utf-8') as stream:
        json.dump(value, stream, sort_keys=True, indent=2)
        stream.write('\n')


if __name__ == '__main__':
    main()
