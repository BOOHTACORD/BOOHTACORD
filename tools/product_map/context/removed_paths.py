"""Prove old runtime paths were tracked regular files that are now absent."""
import os
from pathlib import Path, PurePosixPath

from tools.ci.preflight.inventory import git
from tools.product_map.impact.analyze import RUNTIME_ROOTS


def _path_batches(paths):
    start = used = 0
    for end, path in enumerate(paths):
        # Leave room for Git arguments and quoting under the Windows command-line limit.
        size = len(path.encode('utf-16-le')) * 2 + 8
        if end > start and used + size > 48000:
            yield paths[start:end]
            start, used = end, 0
        used += size
    if start < len(paths):
        yield paths[start:]


def removed_runtime_paths(root, source_state):
    """Return sorted old runtime paths proven removed since the exact merge base.

    A path qualifies only when it is a strict, runtime-rooted candidate from the
    captured source state, is truly absent in the same-root checkout (no regular
    file, directory or symlink) and was a tracked regular file (blob 100644 or
    100755) at source_state['merge_base']. Symlinks, directories, unknown new
    paths and user requests alone never qualify.
    """
    root = Path(root)
    resolved_root = root.resolve()
    candidates = []
    for path in source_state['paths']:
        if (not isinstance(path, str) or not path or '\\' in path or ':' in path or
                PurePosixPath(path).is_absolute() or
                any(part in ('', '.', '..') for part in path.split('/')) or
                any(ord(char) < 32 for char in path)):
            raise ValueError(f'unsafe changed path: {path!r}')
        if not path.startswith(RUNTIME_ROOTS):
            continue
        candidate = resolved_root.joinpath(*PurePosixPath(path).parts)
        if os.path.lexists(candidate):
            continue
        if not candidate.resolve().is_relative_to(resolved_root):
            continue
        candidates.append(path)
    if not candidates:
        return []
    wanted, removed = set(candidates), set()
    for batch in _path_batches(candidates):
        data = git(root, '--literal-pathspecs', 'ls-tree', '--full-tree', '-z',
                   source_state['merge_base'], '--', *batch)
        for record in data.split(b'\0'):
            if not record:
                continue
            meta, separator, raw = record.partition(b'\t')
            if not separator:
                continue
            fields = meta.decode('ascii').split(' ')
            if len(fields) != 3:
                continue
            mode, kind, _oid = fields
            if mode not in ('100644', '100755') or kind != 'blob':
                continue
            path = raw.decode('utf-8')
            if path in wanted:
                removed.add(path)
    return sorted(removed)
