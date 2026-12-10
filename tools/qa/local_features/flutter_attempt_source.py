"""Verify the app checkout and the exact Flutter test harness overlay for one pilot."""
import hashlib
import json
import re
import subprocess
from pathlib import Path

MAX_BLOB_BYTES = 1024 * 1024
MAX_PATHS = 128
SCHEMA = 'flutter-attempt-source/v1'
TEST_PREFIX = 'clients/flutter/test/'
FULL_SHA = re.compile(r'[0-9a-f]{40}')
REGULAR_MODES = ('100644', '100755')


class FlutterAttemptSourceError(Exception):
    """The checkout or harness overlay cannot be accepted as source evidence."""


def _git(root, *args, data=None):
    try:
        return subprocess.check_output(['git', '--no-optional-locks', '-C', str(root), *args],
                                       input=data, stderr=subprocess.DEVNULL)
    except (OSError, subprocess.CalledProcessError) as error:
        raise FlutterAttemptSourceError('git ' + args[0] + ' failed') from error


def _require_sha(value, label):
    if not isinstance(value, str) or not FULL_SHA.fullmatch(value):
        raise FlutterAttemptSourceError(label + ' must be a full commit SHA')
    return value


def _require_paths(values):
    if not isinstance(values, (set, frozenset, list, tuple)) or not values or len(values) > MAX_PATHS:
        raise FlutterAttemptSourceError('explicit bounded test path set required')
    for value in values:
        if not isinstance(value, str):
            raise FlutterAttemptSourceError('invalid repo-relative test path')
        parts = value.split('/')
        if (not value.startswith(TEST_PREFIX) or '\\' in value
                or any(part in ('', '.', '..') for part in parts)):
            raise FlutterAttemptSourceError('invalid repo-relative test path')
    return sorted(set(values))


def _working_bytes(root, path):
    walked = root
    for part in path.split('/'):
        walked /= part
        if walked.is_symlink():
            raise FlutterAttemptSourceError('symlinked test path')
    candidate = root / path
    if not candidate.is_file():
        raise FlutterAttemptSourceError('harness file missing from checkout')
    if not candidate.resolve().is_relative_to(root.resolve()):
        raise FlutterAttemptSourceError('test path outside checkout')
    with candidate.open('rb') as stream:
        data = stream.read(MAX_BLOB_BYTES + 1)
    if len(data) > MAX_BLOB_BYTES:
        raise FlutterAttemptSourceError('harness file exceeds size bound')
    return data


def _harness_blob(root, harness, path):
    raw = _git(root, 'ls-tree', '-z', harness, '--', path)
    if not raw:
        raise FlutterAttemptSourceError('harness blob missing for test path')
    meta, _, name = raw.rstrip(b'\0').partition(b'\t')
    mode, kind, oid = meta.decode('ascii').split()
    if kind != 'blob' or mode not in REGULAR_MODES or name != path.encode('utf-8'):
        raise FlutterAttemptSourceError('harness entry is not a regular file')
    if int(_git(root, 'cat-file', '-s', oid)) > MAX_BLOB_BYTES:
        raise FlutterAttemptSourceError('harness blob exceeds size bound')
    return oid


def _overlay_state(root, allowed):
    allowed_bytes = {path.encode('utf-8') for path in allowed}
    if _git(root, 'diff', '--cached', '--no-renames', '--name-only', '-z'):
        raise FlutterAttemptSourceError('staged changes present')
    tracked = set(_git(root, 'diff', '--no-renames', '--name-only', '-z', 'HEAD').split(b'\0')) - {b''}
    untracked = set(_git(root, 'ls-files', '--others', '--exclude-standard', '-z').split(b'\0')) - {b''}
    if tracked - allowed_bytes:
        raise FlutterAttemptSourceError('unexpected tracked changes outside the overlay')
    if untracked - allowed_bytes:
        raise FlutterAttemptSourceError('unexpected untracked files outside the overlay')


def verify_attempt_source(root, app_sha, harness_sha, paths):
    """Bind the working checkout to the app SHA and every test path to its harness blob."""
    _require_sha(app_sha, 'app')
    _require_sha(harness_sha, 'harness')
    allowed = _require_paths(paths)
    root = Path(root)
    if _git(root, 'rev-parse', 'HEAD').decode('ascii').strip() != app_sha:
        raise FlutterAttemptSourceError('checkout HEAD is not the app SHA')
    if _git(root, 'cat-file', '-t', harness_sha).decode('ascii').strip() != 'commit':
        raise FlutterAttemptSourceError('harness SHA is not a commit')
    _overlay_state(root, allowed)
    blobs = {}
    for path in allowed:
        oid = _harness_blob(root, harness_sha, path)
        working = _working_bytes(root, path)
        working_oid = _git(root, 'hash-object', '--stdin', f'--path={path}', data=working).decode('ascii').strip()
        if working_oid != oid:
            raise FlutterAttemptSourceError('working file differs from harness blob: ' + path)
        blobs[path] = oid
    _overlay_state(root, allowed)
    if _git(root, 'rev-parse', 'HEAD').decode('ascii').strip() != app_sha:
        raise FlutterAttemptSourceError('checkout HEAD changed while verifying the overlay')
    canonical = json.dumps(blobs, sort_keys=True, separators=(',', ':')).encode('utf-8')
    return {'schema': SCHEMA, 'app_sha': app_sha, 'harness_sha': harness_sha, 'blobs': blobs,
            'allowed_digest': hashlib.sha256(canonical).hexdigest(),
            'scope': 'application commit and working harness inputs'}
