"""Read the optional local UTF-8 issue brief for scenario-context (issue #875)."""
import hashlib
from pathlib import Path

MAX_ISSUE_BYTES = 16384


def read_issue_brief(path):
    """Return {'text', 'sha256'} for the local issue brief at `path`.

    `path` is an explicitly supplied local Path (relative to the invocation
    cwd, or absolute). Only regular files are accepted: at most 16384 bytes
    are read in binary mode and decoded as strict UTF-8 without normalising
    line endings. Every failure raises a ValueError mentioning --issue-file
    and never includes the file contents. No network access, no execution.
    """
    target = Path(path)
    if not target.is_file():
        raise ValueError(f'--issue-file must name a regular file: {target}')
    try:
        with target.open('rb') as handle:
            raw = handle.read(MAX_ISSUE_BYTES + 1)
    except OSError as error:
        reason = error.strerror or str(error)
        raise ValueError(f'--issue-file could not be read ({target}): {reason}') from None
    if len(raw) > MAX_ISSUE_BYTES:
        raise ValueError(f'--issue-file exceeds {MAX_ISSUE_BYTES} bytes: {target}')
    try:
        text = raw.decode('utf-8')
    except UnicodeDecodeError:
        raise ValueError(f'--issue-file must be valid UTF-8 text: {target}') from None
    return {'text': text, 'sha256': hashlib.sha256(raw).hexdigest()}
