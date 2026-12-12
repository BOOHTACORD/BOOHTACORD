"""Deterministic source-state capture for the scenario context command (issue #875).

Read-only adapter over the preflight inventory and fingerprint owners. It reports
HEAD, base, merge-base, categorized and distinct paths, plus a fingerprint that
binds the committed, staged and unstaged layers and untracked file bytes. It does
not infer ownership or gates; input validation fails with ValueError, preflight
helper failures propagate unchanged, and state that changes mid-capture raises
SourceStateUnstable instead of emitting unverified data.
"""
import re

from tools.ci.preflight.fingerprint import snapshot
from tools.ci.preflight.inventory import git, inventory

_BASE_SHA = re.compile(r'[0-9a-f]{40}')


class SourceStateUnstable(RuntimeError):
    """Raised when the repository state changes while the source state is captured."""


def _head(root):
    return git(root, 'rev-parse', 'HEAD').decode('ascii').strip()


def capture(root, base):
    """Return the JSON-ready source state for an exact lowercase 40-hex base SHA.

    Raises ValueError for an invalid base, propagates inventory/snapshot failures
    (missing commit, unreadable or disappearing files) unchanged, and raises
    SourceStateUnstable when consecutive observations disagree. Identical input
    state always yields an identical result.
    """
    if not isinstance(base, str) or not _BASE_SHA.fullmatch(base):
        raise ValueError('source-state base must be an exact lowercase commit SHA')
    head = _head(root)
    changes = inventory(root, base)
    if changes['base_commit'] != base:
        raise ValueError('source-state base must name the commit object directly')
    fingerprint = snapshot(root, changes)
    latest = inventory(root, base)
    if (latest != changes or snapshot(root, latest) != fingerprint or _head(root) != head):
        raise SourceStateUnstable('source state changed while it was being captured')
    return {'head': head, 'base_commit': changes['base_commit'], 'merge_base': changes['merge_base'],
            'committed': changes['committed'], 'staged': changes['staged'],
            'unstaged': changes['unstaged'], 'untracked': changes['untracked'],
            'paths': changes['paths'], 'fingerprint': fingerprint}
