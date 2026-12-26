"""Only an owner-signed Windows package can enrich or advance the selector."""
import copy
from unittest.mock import Mock, patch

from tools.release.client_updates.promote_windows_release import promote
from tools.release.desktop_updates.keys import create
from tools.release.desktop_updates.sign import sign
from tools.release.desktop_updates.test_signing import OPENSSL
from . import check_source, intent, release_proof, signed
from .signed_fixture import SignedReleaseFixture


class SignedPromotion(SignedReleaseFixture):
    def test_existing_modern_release_cannot_silently_repeat_the_link(self):
        with self.assertRaisesRegex(ValueError, 'publisher'):
            promote(self.catalog, 50, *self.inputs)
        self.assertEqual(self.catalog.read_bytes(), intent.raw(self.before))

    def test_same_version_enrichment_and_idempotent_recheck(self):
        envelope = self.envelope()
        after = self.promote(envelope)
        expected = copy.deepcopy(self.before)
        expected['catalog_revision'] = 51
        intent.entry(expected)['target']['install_artifact'] = envelope
        self.assertEqual(after, expected)
        self.assertEqual(intent.delta(self.before, after), intent.entry(expected)['target'])
        snapshot = self.catalog.read_bytes()
        self.assertEqual(self.promote(envelope, 51), after)
        self.assertEqual(snapshot, self.catalog.read_bytes())
        with self.assertRaisesRegex(ValueError, 'revision'):
            self.promote(envelope)
        altered = copy.deepcopy(after)
        intent.entry(altered)['target']['summary'] = 'another change'
        with self.assertRaises(ValueError):
            intent.delta(self.before, altered)

    def test_unsigned_damaged_foreign_expired_and_mismatched_metadata(self):
        envelope = self.envelope()
        bad = dict(envelope, signature='A' * 86 + '==')
        foreign_key = self.key.with_name('foreign.pem')
        foreign_public = self.public.with_name('foreign.pub')
        create(foreign_key, foreign_public, OPENSSL)
        foreign = sign(self.payload, self.package, foreign_key, foreign_public, OPENSSL)
        foreign['key_id'] = envelope['key_id']
        for change in (None, {}, bad, foreign, dict(envelope, key_id='unknown'),
                       self.envelope(expires_at='2020-01-01T00:00:00Z'),
                       self.envelope(version='1.0.61'), self.envelope(native_build='97'),
                       self.envelope(download_url=self.payload['download_url'].replace('windows-v1.0.62', 'latest')),
                       self.envelope(release_order=78), self.envelope(channel='beta')):
            with self.subTest(case=str(change)[:42]), self.assertRaises(ValueError):
                self.promote(change)
            self.assertEqual(self.catalog.read_bytes(), intent.raw(self.before))

    def test_package_substitution_and_regression_leave_catalog_unchanged(self):
        envelope = self.envelope()
        original = self.package.read_bytes()
        for changed in (original[:-1], b'X' + original[1:]):
            self.package.write_bytes(changed)
            with self.assertRaisesRegex(ValueError, 'size|digest'):
                self.promote(envelope)
            self.assertEqual(self.catalog.read_bytes(), intent.raw(self.before))
        self.package.write_bytes(original)
        self.target.update(release_order=78, release_id='windows-direct-stable-r78')
        self.catalog.write_bytes(intent.raw(self.before))
        with self.assertRaises(ValueError):
            self.promote(envelope)
        self.assertEqual(self.catalog.read_bytes(), intent.raw(self.before))

    def test_new_release_accepted_but_a_different_embedded_root_fails(self):
        old = copy.deepcopy(self.before)
        intent.entry(old)['target'].update(version='1.0.61', native_build='97', release_order=76,
                                           release_id='windows-direct-stable-r76')
        self.catalog.write_bytes(intent.raw(old))
        after = self.promote(self.envelope())
        self.assertEqual(intent.delta(old, after)['release_order'], 77)
        self.public.write_text('different fixture root')
        with self.assertRaisesRegex(ValueError, 'publisher root'):
            signed.check_package(self.package, self.payload)

    def test_signed_asset_binds_candidate_to_live_release(self):
        after = self.promote(self.envelope())
        target = intent.entry(after)['target']
        release, archive, manifest, sums, _ = self.inputs
        proof = dict(tag=release['tag_name'], source_revision=self.source,
                     manifest_sha256=intent.digest(manifest.read_bytes()),
                     archive_sha256=intent.digest(archive.read_bytes()),
                     checksums_sha256=intent.digest(sums.read_bytes()),
                     asset_inventory_sha256=release_proof.fingerprint(release))
        record = intent.create(intent.raw(self.before), intent.raw(after), self.source, proof)
        api = Mock()
        api.read.side_effect = lambda path: release if path.startswith('/releases/') else {
            'object': {'type': 'commit', 'sha': self.source}}
        release_proof.verify(record, api, target)
        asset = next(row for row in release['assets'] if row['name'] == self.package.name)
        asset['size'] += 1
        proof['asset_inventory_sha256'] = release_proof.fingerprint(release)
        with self.assertRaisesRegex(ValueError, 'Published full NUPKG'):
            release_proof.verify(record, api, target)

    def test_source_ci_rejects_catalog_only_windows_publication(self):
        after = self.promote(self.envelope())
        with patch.object(check_source, 'git', side_effect=[
                f'M\t{intent.PATH}\n'.encode(), intent.raw(after), intent.raw(self.before)]):
            with self.assertRaisesRegex(ValueError, 'reviewed promotion'):
                check_source.validate('a'*40, 'b'*40)
