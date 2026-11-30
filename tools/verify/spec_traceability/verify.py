"""One ordered requirements-packet validator; process entrypoints stay separate.

The manifest, referenced text, provenance, coverage and decision graph form one
validation operation. This module owns its failure order and read-only helpers.
ID coverage never attests semantic approval. See docs/development/module-boundaries.md.
"""
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit

REQ = re.compile(r'^### (REQ-[A-Z-]+-\d{2})\.[^\n]*\n(.*?)(?=^### REQ-|\Z)', re.M | re.S)

STATUSES = {'accepted', 'proposed', 'superseded', 'partially-superseded'}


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
    count = validate_decisions(root, manifest)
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


def repository_path(root, name):
    if not isinstance(name, str) or not name or '\\' in name or ':' in name:
        raise ValueError('Source must be repository-relative')
    root = root.resolve()
    path = (root / name).resolve()
    if Path(name).is_absolute() or not path.is_relative_to(root):
        raise ValueError('Source must be repository-relative')
    return path


def text(root, name):
    path = repository_path(root, name)
    if not path.is_file():
        raise ValueError(f'Missing mandatory source: {name}')
    content = path.read_text(encoding='utf-8-sig')
    if not content.strip():
        raise ValueError(f'Empty mandatory source: {name}')
    return content


def fragments(content):
    result, counts = set(), {}
    for heading in re.findall(r'^#{1,6}\s+(.+?)\s*#*$', content, re.M):
        slug = ''.join(char for char in heading.lower() if char.isalnum() or char in ' _-').replace(' ', '-')
        count = counts.get(slug, 0)
        result.add(f'{slug}-{count}' if count else slug)
        counts[slug] = count + 1
    result.update(re.findall(r'<a\s+(?:id|name)=[\'"]([^\'"]+)[\'"]', content))
    return result


def links(root, name, content):
    for reference in re.findall(r'(?<!!)\[[^\]]+\]\(([^\s)]+)\)', content):
        parsed = urlsplit(reference)
        if parsed.scheme in ('http', 'https', 'mailto'):
            continue
        if parsed.scheme or parsed.netloc or parsed.path.startswith('/'):
            raise ValueError(f'Non-repository normative reference in {name}: {reference}')
        relative = (Path(name).parent / unquote(parsed.path)).as_posix() if parsed.path else name
        path = repository_path(root, relative)
        if not path.exists():
            raise ValueError(f'Unresolved normative reference in {name}: {reference}')
        if parsed.fragment and (not path.is_file() or unquote(parsed.fragment) not in
                                fragments(path.read_text(encoding='utf-8-sig'))):
            raise ValueError(f'Unresolved normative fragment in {name}: {reference}')


def validate_decisions(root, manifest):
    records = manifest['decisions']
    by_path = {item['path']: item for item in records}
    if len(by_path) != len(records):
        raise ValueError('Duplicate decision path')
    for path, item in by_path.items():
        status = item['status']
        content = text(root, path)
        if status not in STATUSES or not re.search(
                rf'^Requirements-Status: {re.escape(status)}$', content, re.M):
            raise ValueError(f'Decision status does not match ADR header: {path}')
        links(root, path, content)
        older, newer = item['supersedes'], item['superseded_by']
        if bool(newer) != (status in {'superseded', 'partially-superseded'}):
            raise ValueError(f'Decision replacement status is inconsistent: {path}')
        for field, targets, reverse in (('supersedes', older, 'superseded_by'),
                                        ('superseded_by', newer, 'supersedes')):
            for target in targets:
                if target == path or target not in by_path or path not in by_path[target][reverse]:
                    raise ValueError(f'Unresolved or nonreciprocal decision replacement: {path} {field}')
                if field == 'superseded_by' and by_path[target]['status'] not in {'accepted', 'partially-superseded'}:
                    raise ValueError(f'Decision replacement must be accepted: {target}')
    for path in manifest['active_decisions']:
        status = by_path.get(path, {}).get('status', 'unregistered')
        if status not in {'accepted', 'partially-superseded'}:
            raise ValueError(f'Current active decision is {status}: {path}')
    expected = {path for path, item in by_path.items() if item['status'] in {'accepted', 'partially-superseded'}}
    if set(manifest['active_decisions']) != expected:
        raise ValueError('Current active decision set is incomplete')
    visiting, visited = set(), set()

    def visit(path):
        if path in visiting:
            raise ValueError(f'Cyclic decision replacement: {path}')
        if path in visited:
            return
        visiting.add(path)
        for target in by_path[path]['superseded_by']:
            visit(target)
        visiting.remove(path)
        visited.add(path)

    for path in by_path:
        visit(path)
    return len(records)
