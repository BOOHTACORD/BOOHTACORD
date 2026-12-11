"""Build private L09 fixture images from the current Web source and lock."""
import hashlib
import os
import subprocess
import tarfile
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory

from tools.load.screen_share_matrix.probe_l01 import require_local_docker

ARCHIVE_ROOTS = ('clients/web', 'tools/audio', 'contracts')
PLAYWRIGHT = 'mcr.microsoft.com/playwright@sha256:eff16c30e6f3f4af0a03fa4b706120d5e9b0891c344a27d64559aff5900a4a27'
ALPINE = 'node@sha256:c610fcdfb1d5b4740dd70c284ed3cb16bb857e0f7166196e36a5501df7a3aa32'
BROWSER_DOCKERFILE = f"""FROM {PLAYWRIGHT}
WORKDIR /checkout/clients/web
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
ADD fixture.tar /checkout/
"""
NETEM_DOCKERFILE = f"""FROM {ALPINE}
RUN apk add --no-cache iproute2-minimal=7.0.0-r0 iproute2-tc=7.0.0-r0
"""


@dataclass(frozen=True)
class FixtureImages:
    browser: str
    netem: str
    source_sha256: str


def _snapshot(checkout, context):
    def git(*args):
        return subprocess.check_output(['git', '-C', str(checkout), *args], timeout=40)

    changed = git('diff', '--name-only', '--no-renames', '-z', 'HEAD', '--', *ARCHIVE_ROOTS)
    added = git('ls-files', '-z', '--others', '--exclude-standard', '--', *ARCHIVE_ROOTS)
    paths = {Path(os.fsdecode(path)).as_posix() for path in (changed + added).split(b'\0') if path}
    base = context.parent / 'head.tar'
    git('archive', '--format=tar', f'--output={base}', 'HEAD', *ARCHIVE_ROOTS)
    archive = context / 'fixture.tar'
    with tarfile.open(base, 'r') as source, tarfile.open(archive, 'w', format=tarfile.PAX_FORMAT) as target:
        for item in source:
            if item.isfile() and item.name not in paths:
                item.mtime = item.uid = item.gid = 0
                with source.extractfile(item) as stream:
                    target.addfile(item, stream)
            elif not item.isfile() and not item.isdir():
                raise ValueError(f'Unsupported entry in L09 snapshot: {item.name}')
        for relative in sorted(paths):
            path = checkout / relative
            if not path.resolve().is_relative_to(checkout) or path.is_symlink():
                raise ValueError(f'Unsupported source path in L09 snapshot: {relative}')
            if path.is_file():
                item = target.gettarinfo(str(path), arcname=relative)
                item.mtime = item.uid = item.gid = 0
                item.uname = item.gname = ''
                with path.open('rb') as stream:
                    target.addfile(item, stream)
    digest = hashlib.sha256()
    with archive.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def _build(tag, context, log_path, *options):
    with log_path.open('w', encoding='utf-8') as log:
        subprocess.run(
            ['docker', 'build', '--pull=false', '--tag', tag, *options, str(context)],
            stdout=log, stderr=subprocess.STDOUT, check=True, timeout=360)
    return subprocess.check_output(
        ['docker', 'image', 'inspect', '--format', '{{.Id}}', tag],
        text=True, timeout=20).strip()


@contextmanager
def fixture_images(checkout, run_directory, run_id):
    require_local_docker()
    checkout = checkout.resolve()
    tags = []
    with TemporaryDirectory(prefix='l09-build-', dir=run_directory) as work:
        browser_context = Path(work) / 'browser'
        netem_context = Path(work) / 'netem'
        browser_context.mkdir()
        netem_context.mkdir()
        source_hash = _snapshot(checkout, browser_context)
        for name in ('package.json', 'package-lock.json'):
            (browser_context / name).write_bytes((checkout / 'clients/web' / name).read_bytes())
        (browser_context / 'Dockerfile').write_text(BROWSER_DOCKERFILE, encoding='utf-8')
        (netem_context / 'Dockerfile').write_text(NETEM_DOCKERFILE, encoding='utf-8')
        try:
            tags.append(f'boohtacord-l09-browser:{run_id}')
            browser = _build(tags[-1], browser_context, run_directory / 'browser-build.log')
            tags.append(f'boohtacord-l09-netem:{run_id}')
            netem = _build(tags[-1], netem_context, run_directory / 'netem-build.log')
            yield FixtureImages(browser, netem, source_hash)
        finally:
            for tag in reversed(tags):
                subprocess.run(['docker', 'image', 'rm', tag], check=False,
                               capture_output=True, timeout=30)
