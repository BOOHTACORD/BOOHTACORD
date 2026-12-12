"""Classify fixed, non-secret rollout markers after a failed execution."""
import re

from .timings import ORDER

FALLBACK = 'deployment_rollout'
PHASES = frozenset({FALLBACK} | {'rollout_after_' + name for name in ORDER})


def classify(raw):
    if not isinstance(raw, str) or not raw or len(raw) > 8192:
        return FALLBACK
    rows = raw.splitlines()
    names = []
    previous = -1
    for index, row in enumerate(rows):
        match = re.fullmatch(r'([a-z_]+) ([0-9]{1,10})', row)
        if not match:
            return FALLBACK
        name, timestamp = match[1], int(match[2])
        if timestamp < previous:
            return FALLBACK
        previous = timestamp
        if (name == 'maintenance_disabled' and index == len(rows) - 1
                and 'maintenance_enabled' in names and len(names) < ORDER.index(name)):
            continue
        if len(names) >= len(ORDER) or name != ORDER[len(names)]:
            return FALLBACK
        names.append(name)
    return 'rollout_after_' + names[-1] if names else FALLBACK
