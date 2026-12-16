"""Bind classic and containerd image IDs to the exact attested config."""
import hashlib
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

from .docker_import import loaded_config_digest


def descriptor(value):
    body = json.dumps(value, separators=(',', ':')).encode()
    digest = 'sha256:' + hashlib.sha256(body).hexdigest()
    return {'digest': digest, 'size': len(body)}, body


def docker_export(path, *, corrupt_config=False, duplicate_manifest=False):
    config, config_body = descriptor({'os': 'linux', 'architecture': 'amd64'})
    manifest, manifest_body = descriptor({'schemaVersion': 2, 'config': config, 'layers': []})
    rows = [('index.json', json.dumps({'schemaVersion': 2, 'manifests': [manifest]}).encode()),
            ('blobs/sha256/' + manifest['digest'][7:], manifest_body),
            ('blobs/sha256/' + config['digest'][7:], config_body + (b'x' if corrupt_config else b''))]
    if duplicate_manifest:
        rows.append(rows[1])
    with tarfile.open(path, 'w') as archive:
        for name, body in rows:
            entry = tarfile.TarInfo(name)
            entry.size = len(body)
            archive.addfile(entry, io.BytesIO(body))
    return manifest['digest'], config['digest']


class DockerImportTests(unittest.TestCase):
    def test_classic_id_already_binds_the_config(self):
        expected = 'sha256:' + 'c' * 64
        self.assertEqual(expected, loaded_config_digest(Path('unneeded.tar'), expected, expected))

    def test_containerd_id_binds_the_manifest_and_its_verified_config(self):
        with tempfile.TemporaryDirectory() as temp:
            archive = Path(temp) / 'docker.tar'
            image_id, config = docker_export(archive)
            self.assertNotEqual(image_id, config)
            self.assertEqual(config, loaded_config_digest(archive, image_id, config))

    def test_matching_archive_does_not_authorize_another_loaded_id_or_config(self):
        foreign = 'sha256:' + '0' * 64
        with tempfile.TemporaryDirectory() as temp:
            archive = Path(temp) / 'docker.tar'
            image_id, config = docker_export(archive)
            with self.assertRaises(ValueError):
                loaded_config_digest(archive, foreign, config)
            with self.assertRaises(ValueError):
                loaded_config_digest(archive, image_id, foreign)

    def test_corrupted_config_and_duplicate_manifest_are_rejected(self):
        for mutation in ('corrupt_config', 'duplicate_manifest'):
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as temp:
                archive = Path(temp) / 'docker.tar'
                image_id, config = docker_export(archive, **{mutation: True})
                with self.assertRaises(ValueError):
                    loaded_config_digest(archive, image_id, config)
