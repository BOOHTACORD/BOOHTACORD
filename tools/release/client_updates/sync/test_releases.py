import hashlib
import json
import unittest

from .releases import verify, latest


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        name = 'BOOHTACORD-macos-v1.2.3.zip'
        self.sha = 'a'*40
        manifest = dict(platform='macos', schema_version=1, application_id='ru.boohtacord.boohtacordDesktop',
                        source_revision=self.sha, source_dirty=False, version='1.2.3+4',
                        release_id='macos-direct-stable-r7', release_order=7, architectures=['arm64','x86_64'],
                        files={name: dict(bytes=10, sha256='e'*64)})
        self.raw = json.dumps(manifest).encode()
        self.release = dict(tag_name='macos-v1.2.3', published_at='2026-01-01T00:00:00Z',
                            draft=False, prerelease=False, assets=[
            dict(name=name, digest='sha256:'+'e'*64, size=10, state='uploaded'),
            dict(name='artifact-manifest.json', digest='sha256:'+hashlib.sha256(self.raw).hexdigest(),
                 size=len(self.raw), state='uploaded')])

    def test_select_latest_complete_version(self):
        other = dict(self.release, tag_name='macos-v1.10.0', prerelease=True)
        self.assertEqual(latest([other,self.release], 'macos'), self.release)
        self.assertEqual(verify('macos', self.release, self.raw, self.sha)['native_build'], '4')

    def test_no_missing_or_replaced_files(self):
        for raw, sha in [(self.raw+b' ', self.sha), (self.raw, 'b'*40)]:
            with self.assertRaises(ValueError):
                verify('macos', self.release, raw, sha)
        self.release['assets'][0]['size'] += 1
        with self.assertRaises(ValueError):
            verify('macos', self.release, self.raw, self.sha)
