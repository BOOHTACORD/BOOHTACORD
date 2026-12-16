"""Resolve a Docker-loaded image ID to its attested image config."""
import hashlib
import json
import re
import tarfile

from tools.release.bundle.manifest import require

DIGEST = re.compile(r'sha256:[0-9a-f]{64}')
MAX_METADATA_SIZE = 32 * 1024 * 1024


def unique_fields(pairs):
    fields = {}
    for key, value in pairs:
        require(key not in fields, 'Ambiguous Docker export metadata')
        fields[key] = value
    return fields


def member_bytes(archive, name):
    members = [member for member in archive.getmembers() if member.name == name]
    require(len(members) == 1 and members[0].isfile()
            and 0 < members[0].size <= MAX_METADATA_SIZE, 'Invalid Docker export metadata member')
    with archive.extractfile(members[0]) as stream:
        return stream.read()


def document(data):
    value = json.loads(data, object_pairs_hook=unique_fields)
    require(isinstance(value, dict), 'Invalid Docker export document')
    return value


def checked_blob(archive, descriptor):
    require(isinstance(descriptor, dict), 'Invalid Docker export descriptor')
    digest = descriptor.get('digest')
    require(isinstance(digest, str) and DIGEST.fullmatch(digest), 'Invalid Docker export digest')
    data = member_bytes(archive, 'blobs/sha256/' + digest[7:])
    require(len(data) == descriptor.get('size') and 'sha256:' + hashlib.sha256(data).hexdigest() == digest,
            'Docker export blob differs from its descriptor')
    return digest, document(data)


def loaded_config_digest(archive_path, loaded_id, verified_config):
    if loaded_id == verified_config:
        return verified_config
    # Containerd reports the exported runtime manifest ID. Bind it to the
    # config through content-addressed blobs from this single-platform export.
    with tarfile.open(archive_path, 'r:') as archive:
        index = document(member_bytes(archive, 'index.json'))
        manifests = index.get('manifests')
        require(index.get('schemaVersion') == 2 and isinstance(manifests, list) and len(manifests) == 1,
                'Ambiguous Docker export manifest')
        manifest_digest, manifest = checked_blob(archive, manifests[0])
        require(manifest_digest == loaded_id and manifest.get('schemaVersion') == 2,
                'Loaded Docker image ID differs from the exported runtime manifest')
        config_digest, config = checked_blob(archive, manifest.get('config'))
        require(config_digest == verified_config and config.get('os') == 'linux'
                and config.get('architecture') == 'amd64', 'Loaded Docker config differs from the verified OCI config')
        return config_digest
