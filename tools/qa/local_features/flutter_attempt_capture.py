"""Capture one source-verified Flutter test attempt."""
import json
import re
import stat
import subprocess
import time
from pathlib import Path

from .flutter_attempt import FlutterAttemptError, read_attempt
from .flutter_attempt_source import TEST_PREFIX, FlutterAttemptSourceError, verify_attempt_source
from .flutter_attempt_process import run_flutter

APP_PREFIX = 'clients/flutter/'
FLAG_ARGS = ('test', '--no-pub', '--machine', '--concurrency=1')
PLATFORMS = ('android', 'ios', 'macos', 'windows')
SCHEMA = 'flutter-attempt-capture/v2'
MAX_RESULT_BYTES = 256 * 1024
RUN_SCOPE = {
    'environment': 'host Flutter test',
    'artifacts': {'machine': 'stdout.jsonl', 'diagnostics': 'stderr.log'},
    'cleanup': 'native process exited',
    'limits': 'Physical and installed-client verification require separate runs.',
}
MAX_SELECTED = 32
SAFE_ARG = re.compile(r'[A-Za-z0-9][A-Za-z0-9._=/-]*')
SAFE_EXEC = re.compile(r'[A-Za-z0-9._:/\\-]+')
SAFE_NAME = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]*')


class AttemptInputError(Exception):
    """The explicit attempt inputs cannot be accepted."""


class AttemptInfrastructureError(Exception):
    """The native launch, timeout or protocol cannot produce evidence."""


def _require_path(value):
    if (not isinstance(value, str) or not value.startswith(TEST_PREFIX) or '\\' in value
            or any(part in ('', '.', '..') for part in value.split('/'))
            or not SAFE_ARG.fullmatch(value) or not value.endswith('_test.dart')):
        raise AttemptInputError('unsafe repo-relative test path')


def _verify(root, app_sha, harness_sha, paths):
    try:
        return verify_attempt_source(root, app_sha, harness_sha, paths)
    except FlutterAttemptSourceError as error:
        raise AttemptInputError(str(error)) from error


def validate_selection(harness_paths, selected_paths):
    if not isinstance(harness_paths, (list, tuple, set, frozenset)) or not harness_paths:
        raise AttemptInputError('explicit harness path set required')
    if not isinstance(selected_paths, (list, tuple)) or not 1 <= len(selected_paths) <= MAX_SELECTED:
        raise AttemptInputError('explicit bounded test set required')
    for value in selected_paths:
        _require_path(value)
        if value not in harness_paths:
            raise AttemptInputError('selected test path outside harness overlay')
    if len(set(selected_paths)) != len(selected_paths):
        raise AttemptInputError('selected test set must be unique and bounded')
    return sorted(selected_paths)


def capture_attempt(root, flutter_executable, app_sha, harness_sha, harness_paths,
                    selected_paths, platform, output_name, timeout):
    """Run the fixed Flutter test command once and keep its verified evidence."""
    root = Path(root)
    if not root.is_dir() or root.is_symlink():
        raise AttemptInputError('checkout root must be a real directory')
    if not isinstance(flutter_executable, str) or not SAFE_EXEC.fullmatch(flutter_executable):
        raise AttemptInputError('flutter executable must be a safe path')
    executable = Path(flutter_executable)
    if not executable.is_absolute() or '..' in executable.parts or not executable.is_file():
        raise AttemptInputError('flutter executable must be an existing direct file')
    if platform not in PLATFORMS:
        raise AttemptInputError('unsupported declared platform')
    if type(timeout) is not int or timeout <= 0:
        raise AttemptInputError('timeout must be a positive integer')
    if not isinstance(output_name, str) or len(output_name) > 128 or not SAFE_NAME.fullmatch(output_name):
        raise AttemptInputError('output name must be one safe component')
    selected = validate_selection(harness_paths, selected_paths)
    proof = _verify(root, app_sha, harness_sha, harness_paths)
    out_root = root / '.out'
    if (not out_root.is_dir() or out_root.is_symlink()
            or getattr(out_root.lstat(), 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise AttemptInputError('existing repository .out directory required')
    destination = out_root / output_name
    try:
        destination.mkdir()
    except FileExistsError:
        raise AttemptInputError('attempt output already exists') from None
    argv = [flutter_executable, *FLAG_ARGS, *(path[len(APP_PREFIX):] for path in selected)]
    stdout_path, stderr_path = destination / 'stdout.jsonl', destination / 'stderr.log'
    started = time.monotonic()
    with stdout_path.open('xb') as out, stderr_path.open('xb') as err:
        try:
            run_flutter(argv, timeout=timeout, cwd=root / 'clients' / 'flutter', stdout=out, stderr=err)
            code = 0
        except subprocess.CalledProcessError as error:
            code = error.returncode
        except (OSError, subprocess.SubprocessError) as error:
            raise AttemptInfrastructureError('native launch, timeout or termination failed') from error
    elapsed_ms = int((time.monotonic() - started) * 1000)
    if _verify(root, app_sha, harness_sha, harness_paths) != proof:
        raise AttemptInputError('source identity changed during the attempt')
    try:
        evidence = read_attempt(stdout_path, code)
    except FlutterAttemptError as error:
        raise AttemptInfrastructureError('native protocol or exit status cannot be validated') from error
    result = {'schema': SCHEMA, 'status': 'GREEN' if code == 0 else 'RED', 'platform': platform,
              'exit_code': code, 'argv': argv, 'elapsed_ms': elapsed_ms,
              'source': proof, 'evidence': evidence, 'scope': RUN_SCOPE}
    payload = (json.dumps(result, sort_keys=True) + '\n').encode('utf-8')
    if len(payload) > MAX_RESULT_BYTES:
        raise AttemptInfrastructureError('capture exceeds the report size limit')
    with (destination / 'result.json').open('xb') as stream:
        stream.write(payload)
    return result
