"""Bind a saved Flutter attempt to the expected checkout and raw evidence."""
import json
import stat
from pathlib import Path

from .flutter_attempt import FlutterAttemptError, read_attempt
from .flutter_attempt_capture import (
    APP_PREFIX, FLAG_ARGS, MAX_RESULT_BYTES, PLATFORMS, RUN_SCOPE, SAFE_EXEC, SAFE_NAME, SCHEMA,
    AttemptInputError, validate_selection,
)
from .flutter_attempt_source import FlutterAttemptSourceError, verify_attempt_source

LEGACY_SCHEMA = 'flutter-attempt-capture/v1'
RESULT_KEYS = frozenset({'schema', 'status', 'platform', 'exit_code', 'argv',
                         'elapsed_ms', 'source', 'evidence'})


class AttemptVerificationError(Exception):
    """The saved attempt cannot be verified against the current expectations."""


def _checked_entry(destination, name, regular):
    path = destination / name
    try:
        info = path.lstat()
    except OSError:
        raise AttemptVerificationError('saved attempt entry is missing: ' + name) from None
    kind_ok = stat.S_ISREG(info.st_mode) if regular else stat.S_ISDIR(info.st_mode)
    if (not kind_ok
            or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise AttemptVerificationError('saved attempt entry is not a plain entry: ' + name)
    return path


def _unique_fields(pairs):
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise AttemptVerificationError('duplicate saved result field')
    return fields


def _read_result(path):
    try:
        with path.open('rb') as stream:
            raw = stream.read(MAX_RESULT_BYTES + 1)
    except OSError:
        raise AttemptVerificationError('saved result cannot be read') from None
    if len(raw) > MAX_RESULT_BYTES:
        raise AttemptVerificationError('saved result exceeds the strict size bound')
    try:
        result = json.loads(raw.decode('utf-8'), object_pairs_hook=_unique_fields)
    except (ValueError, RecursionError):
        raise AttemptVerificationError('invalid saved JSON') from None
    if not isinstance(result, dict):
        raise AttemptVerificationError('saved result must be an object')
    if result.get('schema') == SCHEMA:
        if set(result) != RESULT_KEYS | {'scope'} or result['scope'] != RUN_SCOPE:
            raise AttemptVerificationError('saved attempt scope or artifact references differ')
    elif result.get('schema') != LEGACY_SCHEMA or set(result) != RESULT_KEYS:
        raise AttemptVerificationError('saved result must be one capture JSON object')
    return result


def verify_saved_attempt(root, output_name, app_sha, harness_sha, harness_paths,
                         selected_paths, platform):
    """Re-verify one saved attempt against explicit current expectations."""
    root = Path(root)
    if not root.is_dir() or root.is_symlink():
        raise AttemptVerificationError('checkout root must be a real directory')
    if (not isinstance(output_name, str) or len(output_name) > 128
            or not SAFE_NAME.fullmatch(output_name)):
        raise AttemptVerificationError('output name must be one safe component')
    if platform not in PLATFORMS:
        raise AttemptVerificationError('unsupported declared platform')
    try:
        selected = validate_selection(harness_paths, selected_paths)
    except AttemptInputError as error:
        raise AttemptVerificationError(str(error)) from error
    out_root = _checked_entry(root, '.out', False)
    destination = _checked_entry(out_root, output_name, False)
    result = _read_result(_checked_entry(destination, 'result.json', True))
    stdout_path = _checked_entry(destination, 'stdout.jsonl', True)
    _checked_entry(destination, 'stderr.log', True)
    if result['platform'] != platform:
        raise AttemptVerificationError('saved schema or platform mismatch')
    exit_code = result['exit_code']
    if type(exit_code) is not int or exit_code not in (0, 1):
        raise AttemptVerificationError('saved exit code is invalid')
    if result['status'] != ('GREEN' if exit_code == 0 else 'RED'):
        raise AttemptVerificationError('saved status does not match the exit code')
    argv = result['argv']
    if (not isinstance(argv, list)
            or len(argv) != 1 + len(FLAG_ARGS) + len(selected)
            or argv[1:] != [*FLAG_ARGS, *[path[len(APP_PREFIX):] for path in selected]]
            or not isinstance(argv[0], str) or not SAFE_EXEC.fullmatch(argv[0])
            or not Path(argv[0]).is_absolute() or '..' in Path(argv[0]).parts):
        raise AttemptVerificationError('saved argv does not match the fixed command')
    if type(result['elapsed_ms']) is not int or result['elapsed_ms'] < 0:
        raise AttemptVerificationError('saved elapsed time is invalid')
    try:
        proof = verify_attempt_source(root, app_sha, harness_sha, harness_paths)
    except FlutterAttemptSourceError:
        raise AttemptVerificationError('saved source proof no longer matches the checkout') from None
    if result['source'] != proof:
        raise AttemptVerificationError('saved source proof differs from the current proof')
    try:
        evidence = read_attempt(stdout_path, exit_code)
    except FlutterAttemptError:
        raise AttemptVerificationError('saved stdout cannot be revalidated') from None
    if json.dumps(evidence, sort_keys=True) != json.dumps(result['evidence'], sort_keys=True):
        raise AttemptVerificationError('saved evidence differs from the regenerated evidence')
    return result
