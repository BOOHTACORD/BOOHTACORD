"""Render the pinned DM history DTO leaves from the shared canonical OpenAPI.

The canonical contracts/openapi.yaml stays the only input. The model allowlist
in lock.json selects the four response schemas after generation, so no
operation, schema graph or security scheme is re-authored here.
"""
import shutil
import subprocess
from pathlib import Path

from . import toolchain

ROOT = toolchain.ROOT
DART_BUILD_EXCLUDES = ('.dart_tool', 'build', '.pub-cache')
# The Dart leaf files that are authored (not generator output) and carry the
# committed dependency lock; a fresh build copies exactly these plus the rendered
# models, so no stale generated output can leak into a comparison or a build.
DART_AUTHORED = ('pubspec.yaml', 'pubspec.lock', 'lib/dm_history_transport.dart')


def _run(command, cwd=None):
    subprocess.run(command, cwd=cwd, check=True)


def _spec(language):
    return toolchain.lock()['outputs'][language]


def render(language, staging):
    """Run the pinned generator for one language into staging."""
    spec = _spec(language)
    staging = Path(staging)
    _run([toolchain.java(), '-jar', str(toolchain.jar()), 'generate',
          '-i', str(ROOT / toolchain.lock()['spec']), '-g', spec['generator'],
          '-o', str(staging), '-q', *spec['arguments']])
    for relative in spec.get('generator_files', spec['files']):
        if not (staging / relative).is_file():
            raise RuntimeError(f'{language} generator did not emit {relative}')
    return staging


def collect(language, staging, destination):
    """Collect only allowlisted source with canonical line whitespace."""
    staging, destination = Path(staging), Path(destination)
    for relative in _spec(language).get('generator_files', _spec(language)['files']):
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        source = (staging / relative).read_bytes().replace(b'\r\n', b'\n')
        lines = (line.rstrip(b' \t') for line in source.split(b'\n'))
        target.write_bytes(b'\n'.join(lines).rstrip(b'\n') + b'\n')


def dart_build(package):
    """Materialise the json_serializable parts inside a rendered Dart leaf.

    ``pub get --enforce-lockfile`` resolves exactly the committed ``pubspec.lock``:
    a missing or changed dependency fails loudly instead of silently rewriting the
    lock and becoming the checked build.
    """
    package = Path(package)
    _run([toolchain.dart(), 'pub', 'get', '--enforce-lockfile'], cwd=package)
    # The fresh check uses the same builders without compiling an AOT binary.
    _run([toolchain.dart(), 'run', 'build_runner', 'build', '--force-jit'], cwd=package)


def dart_leaf(authored_from, staging, leaf_dir):
    """Materialise a fresh Dart leaf with the committed lock enforced.

    Only the authored inputs and the committed ``pubspec.lock`` are copied in from
    ``authored_from`` — never stale generated output — the freshly rendered models
    are collected from ``staging``, and the json_serializable parts are built with
    the lock enforced. Returns the built leaf directory.
    """
    authored_from, staging, leaf_dir = Path(authored_from), Path(staging), Path(leaf_dir)
    leaf_dir.mkdir(parents=True, exist_ok=True)
    for relative in DART_AUTHORED:
        target = leaf_dir / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(authored_from / relative, target)
    collect('dart', staging, leaf_dir)
    dart_build(leaf_dir)
    return leaf_dir


def relative_files(directory):
    """Sorted repository-relative file list of a leaf, without build trees."""
    directory = Path(directory)
    return sorted(str(path.relative_to(directory)).replace('\\', '/')
                  for path in directory.rglob('*')
                  if path.is_file()
                  and not set(path.relative_to(directory).parts) & set(DART_BUILD_EXCLUDES))
