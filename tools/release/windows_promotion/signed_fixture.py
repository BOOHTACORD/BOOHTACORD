"""Synthetic Windows publisher and full release fixture. No actual release data."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from tools.release.client_updates.promote_windows_release import promote
from tools.release.client_updates.windows_release_verification import verify_release
from tools.release.desktop_updates.keys import create
from tools.release.desktop_updates.sign import sign
from tools.release.desktop_updates.test_signing import OPENSSL
from tools.release.native_contract.test_assets import fixture, rewrite_sums
from . import intent, request, signed
from .test_intent import catalogs


class SignedReleaseFixture(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        identity = dict(version='1.0.62', native_build='98', release_order=77, release_id='windows-direct-stable-r77')
        with patch('tools.release.native_contract.test_assets.load', return_value=identity), \
                patch('tools.release.native_artifact.manifest.load', return_value=identity):
            folder, context = fixture(root, 'windows')
        self.source = context['source_revision']
        self.key = root / 'synthetic.pem'
        self.public = root / 'test.pub'
        create(self.key, self.public, OPENSSL)
        self.package = next(folder.glob('*-full.nupkg'))
        with zipfile.ZipFile(self.package, 'w') as package:
            package.write(self.public, 'lib/net45/data/flutter_assets/assets/updates/publisher.pub')
        rewrite_sums(folder)
        tag = context['tag']
        self.release = dict(tag_name=tag, draft=False, prerelease=False, published_at='2026-12-22T20:52:44Z',
                            html_url=f'https://github.com/{intent.REPOSITORY}/releases/tag/{tag}', assets=[])
        for index, file in enumerate(folder.iterdir(), 1):
            self.release['assets'].append(dict(
                name=file.name, id=index, size=file.stat().st_size, state='uploaded',
                digest='sha256:' + intent.digest(file.read_bytes()),
                browser_download_url=f'https://github.com/{intent.REPOSITORY}/releases/download/{tag}/{file.name}'))
        self.inputs = (self.release, next(folder.glob('*.zip')), folder / 'artifact-manifest.json',
                       folder / 'SHA256SUMS', intent.REPOSITORY)
        self.target = verify_release(*self.inputs)
        (folder / 'release.json').write_text(json.dumps(self.release))
        self.enterContext(patch.object(signed, 'PUBLIC', self.public))
        self.catalog = root / 'catalog.json'
        self.before = catalogs()[1]
        self.before['catalog_revision'] = 50
        intent.entry(self.before)['target'] = self.target
        self.catalog.write_bytes(intent.raw(self.before))
        self.expiry = (datetime.now(timezone.utc) + timedelta(days=10)).strftime('%Y-%m-%dT%H:%M:%SZ')

        self.payload = request.request(folder, tag, self.expiry)

    def envelope(self, **changes):
        return sign(self.payload | changes, self.package, self.key, self.public, OPENSSL)

    def promote(self, envelope, revision=50):
        return promote(self.catalog, revision, *self.inputs, envelope=envelope)
