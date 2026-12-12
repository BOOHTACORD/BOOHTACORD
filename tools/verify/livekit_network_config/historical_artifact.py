"""Read an immutable source revision for historical evidence verification."""
import re
import subprocess
from pathlib import PurePosixPath

HISTORICAL_ARTIFACTS = frozenset({
    'backlog/tasks.yaml', 'tools/qa/local_features/features.json',
    'tools/verify/livekit_network_config/check.py',
})

# The 2026-11-30 reviewed-actions record pins these CI files.
REVIEWED_ACTIONS_REVISION = '5ba40c8e75b707cc8928e0094acd02f54c1c21dc'
REVIEWED_ACTIONS_ARTIFACTS = frozenset({
    'tools/ci/select_changes/dependencies.json',
    'tools/ci/actual_acceptance/plan-v1.json',
    'tools/ci/select_changes/test_routing.py',
    'tools/ci/actual_acceptance/test_plan.py',
    'tools/verify/action_pins/pins.json',
})


def configuration_evidence_content(root, revision, path):
    if path in REVIEWED_ACTIONS_ARTIFACTS:
        return content_at_revision(root, REVIEWED_ACTIONS_REVISION, path)
    if path == '.github/workflows/ci-contracts.yaml':
        return content_at_revision(root, '8918bc95a3fcf87f518d97aba62ff365c15d51a0', path)
    return evidence_content(root, revision, path)


def evidence_content(root, revision, path):
    validate_path(path)
    if path in HISTORICAL_ARTIFACTS:
        return content_at_revision(root, revision, path)
    return (root / path).read_bytes()


def validate_path(path):
    parts = PurePosixPath(path)
    if not path or parts.is_absolute() or '..' in parts.parts or ':' in path or '\\' in path:
        raise ValueError('Unsupported historical source')


def content_at_revision(root, revision, path):
    validate_path(path)
    if not re.fullmatch(r'[0-9a-f]{40}', revision):
        raise ValueError('Unsupported historical revision')
    try:
        return subprocess.check_output(['git', '-C', str(root), 'show', f'{revision}:{path}'],
                                       stderr=subprocess.DEVNULL)
    except (OSError, subprocess.CalledProcessError) as error:
        raise RuntimeError('Historical source is unavailable') from error
