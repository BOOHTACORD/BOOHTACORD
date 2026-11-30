"""Small, fully local normative packet for validator regression tests."""
import hashlib
import json


def write(root, path, text):
    target = root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding='utf-8')


def packet(root):
    requirements = [f'REQ-TEST-{i:02d}' for i in range(1, 40)]
    baseline = 'docs/requirements/legacy/brief.md'
    current = 'docs/requirements/current.md'
    decision = 'docs/adr/accepted.md'
    write(root, baseline, ''.join(f'### {item}. Policy\n\nRequired behaviour.\n\n' for item in requirements))
    write(root, current, '# Current requirements\n\nRequirements-Revision: 2026-11-30.1\n\n'
          '[Original](legacy/brief.md) and [decision](../adr/accepted.md#decision).\n')
    write(root, decision, '# Decision record\n\nRequirements-Status: accepted\n\n## Decision\n\nKeep the boundary.\n')
    write(root, 'SPEC.md', '\n'.join(f'- id: CAP-{i}' for i in range(1, 11)))
    write(root, 'backlog/tasks.yaml', '\n'.join(requirements))
    write(root, 'backlog/approved-requirements.json', json.dumps({
        'requirement_ids': requirements, 'source_sha256': hashlib.sha256((root / baseline).read_bytes()).hexdigest()}))
    manifest = {'schema_version': 1, 'revision': '2026-11-30.1', 'current': current,
                'baseline': baseline, 'documents': [current], 'capabilities': 'SPEC.md',
                'active_decisions': [decision],
                'decisions': [{'path': decision, 'status': 'accepted', 'supersedes': [], 'superseded_by': []}]}
    save(root, manifest)
    return manifest


def save(root, manifest):
    write(root, 'docs/requirements/manifest.json', json.dumps(manifest))
