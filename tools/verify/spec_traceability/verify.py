"""Check source availability, provenance and ID coverage, not semantic approval."""
import hashlib
import json
import re
from pathlib import Path
from . import decisions
from .sources import links, repository_path, text

REQ = re.compile(r'^### (REQ-[A-Z-]+-\d{2})\.[^\n]*\n(.*?)(?=^### REQ-|\Z)', re.M | re.S)


def verify(root, legacy=None):
    root = Path(root)
    manifest = json.loads(text(root, 'docs/requirements/manifest.json'))
    if manifest['schema_version'] != 1 or not re.fullmatch(r'\d{4}-\d{2}-\d{2}\.\d+', manifest['revision']):
        raise ValueError('Unsupported requirements schema/revision')
    if manifest['current'] not in manifest['documents']:
        raise ValueError('The current source must be in mandatory documents')
    baseline = text(root, manifest['baseline'])
    for name in manifest['documents']:
        content = text(root, name)
        links(root, name, content)
    current = text(root, manifest['current'])
    if not re.search(rf'^Requirements-Revision: {re.escape(manifest["revision"])}$', current, re.M):
        raise ValueError('Current requirements revision does not match manifest')
    index = json.loads(text(root, 'backlog/approved-requirements.json'))
    requirements = index['requirement_ids']
    if len(requirements) != 39 or len(set(requirements)) != 39 or any(
            not re.fullmatch(r'REQ-[A-Z-]+-\d{2}', item) for item in requirements):
        raise ValueError('Approved requirement index must contain 39 unique REQ IDs')
    digest = hashlib.sha256(repository_path(root, manifest['baseline']).read_bytes()).hexdigest()
    if digest != index['source_sha256']:
        raise ValueError('Repository original SHA-256 does not match preserved index')
    sections = REQ.findall(baseline)
    ids = [item[0] for item in sections]
    if len(ids) != 39 or set(ids) != set(requirements):
        raise ValueError('Missing or duplicate normative REQ: ' + ', '.join(sorted(set(requirements) - set(ids))))
    if any(not body.strip() for _, body in sections):
        raise ValueError('REQ heading is missing normative text')
    backlog = text(root, 'backlog/tasks.yaml')
    missing = [item for item in requirements if not re.search(rf'\b{re.escape(item)}\b', backlog)]
    if missing:
        raise ValueError('Missing backlog references: ' + ', '.join(missing))
    capabilities = re.findall(r'^- id: (CAP-\d+)\s*$', text(root, manifest['capabilities']), re.M)
    expected = {f'CAP-{i}' for i in range(1, 11)}
    if len(capabilities) != 10 or set(capabilities) != expected:
        raise ValueError('Missing or duplicate stable capabilities: ' + ', '.join(sorted(expected - set(capabilities))))
    count = decisions.validate(root, manifest)
    legacy_result = 'not requested'
    if legacy:
        path = Path(legacy)
        if not path.is_file():
            raise ValueError('Explicit legacy provenance file is unavailable')
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError('Explicit legacy provenance SHA-256 does not match original')
        legacy_result = 'SHA-256 matched'
    return {'revision': manifest['revision'], 'requirement_count': 39, 'capability_count': 10,
            'normative_documents': len(manifest['documents']), 'baseline_sha256': digest,
            'decision_count': count, 'legacy_provenance': legacy_result,
            'semantic_approval': 'not attested by this check'}
