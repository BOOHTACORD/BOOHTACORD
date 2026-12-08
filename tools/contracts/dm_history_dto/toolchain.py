"""Resolve the pinned OpenAPI Generator JAR, Java and Dart for DTO generation.

Resolution order per tool: environment override, then the git-ignored machine
local override ``.out/dm-history-dto/toolchain.json``, then the portable
default. A clean checkout therefore needs neither local absolute paths nor a
pre-installed JAR: the pinned artifact is downloaded and checksum-verified.
"""
import hashlib
import json
import os
import subprocess
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
LOCK_PATH = Path(__file__).resolve().parent / 'lock.json'
LOCAL_PATH = ROOT / '.out/dm-history-dto/toolchain.json'

# Bounded bootstrap download: socket timeout per read, 1 MiB blocks, and a hard
# size ceiling well above the pinned ~31 MiB JAR so a reset or a hostile endpoint
# can never wedge a zero-byte final file or fill the disk.
_DOWNLOAD_TIMEOUT = 60
_DOWNLOAD_BLOCK = 1024 * 1024
_DOWNLOAD_MAX_BYTES = 64 * 1024 * 1024


def lock():
    return json.loads(LOCK_PATH.read_text(encoding='utf-8'))


def _overrides():
    if not LOCAL_PATH.is_file():
        return {}
    return json.loads(LOCAL_PATH.read_text(encoding='utf-8'))


def jar():
    """Pinned generator JAR path, checksum-verified against the lock."""
    generator = lock()['generator']
    candidate = os.environ.get(generator['jar_env']) or _overrides().get('jar')
    path = Path(candidate) if candidate else ROOT / generator['jar_default']
    if not path.is_file():
        _download(generator, path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != generator['sha256']:
        raise RuntimeError(f'OpenAPI Generator JAR sha256 {digest} != pinned '
                           f'{generator["sha256"]}: {path}')
    return path


def _download(generator, path):
    """Fetch the pinned JAR into a unique sibling temp file, verify, then publish.

    A transport reset before the first byte must not leave a truncated final file
    behind: partial bytes stay in the temp file, which is removed on any error, so
    the next call retries the network instead of failing forever on the checksum of
    an empty file. The SHA-256 is checked before the atomic publish, and an
    explicitly supplied preexisting file is never touched by this path.
    """
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = path.parent / f'{path.name}.{uuid.uuid4().hex}.part'
    digest = hashlib.sha256()
    total = 0
    try:
        with urllib.request.urlopen(generator['url'], timeout=_DOWNLOAD_TIMEOUT) as source, \
                temp_path.open('wb') as target:
            while block := source.read(_DOWNLOAD_BLOCK):
                total += len(block)
                if total > _DOWNLOAD_MAX_BYTES:
                    raise ValueError('OpenAPI Generator JAR exceeds the download bound')
                digest.update(block)
                target.write(block)
        if digest.hexdigest() != generator['sha256']:
            raise RuntimeError(f'bootstrapped OpenAPI Generator sha256 '
                               f'{digest.hexdigest()} != pinned {generator["sha256"]}')
        try:
            os.link(temp_path, path)
        except FileExistsError:
            # Windows: a concurrent cold caller can publish the verified JAR
            # first, and a reader may still hold the final file open. The
            # hard-link publish is atomic create-if-absent, so an already
            # published destination is never replaced even when a replace would
            # succeed; there is no second publish step to race on. Accept the
            # race only when the existing final file carries the pinned SHA,
            # i.e. a fully verified winner exists; drop this call's temporary
            # file. Without a verified winner the original error stands, the
            # existing file stays untouched, and the outer handler removes the
            # temporary file.
            try:
                winner = path.is_file() and hashlib.sha256(
                    path.read_bytes()).hexdigest() == generator['sha256']
            except OSError:
                winner = False
            if not winner:
                raise
            temp_path.unlink(missing_ok=True)
            return
        temp_path.unlink(missing_ok=True)
    except BaseException:
        temp_path.unlink(missing_ok=True)
        raise


def java():
    pinned = lock()['generator']
    candidate = os.environ.get(pinned['java_env']) or _overrides().get('java')
    return candidate or pinned['java_default']


def dart():
    pinned = lock()['dart']
    candidate = os.environ.get(pinned['dart_env']) or _overrides().get('dart')
    return candidate or pinned['dart_default']


def generator_version(jar_path):
    completed = subprocess.run([java(), '-jar', str(jar_path), 'version'],
                               capture_output=True, text=True, check=True)
    return completed.stdout.strip()
