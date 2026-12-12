"""Fail when a committed DTO leaf differs from a fresh pinned regeneration.

Every language is regenerated into a separate temporary folder before any
comparison, so the check never mutates the committed tree. The file list and
the content of each allowlisted file are compared; line endings are normalised
because the repository checks out CRLF on Windows while the generator emits LF.
"""
import argparse
import tempfile
from pathlib import Path

from . import generation, toolchain

ROOT = toolchain.ROOT


def _content(path):
    return path.read_bytes().replace(b'\r\n', b'\n')


def _committed_expected(language, spec):
    files = sorted(spec['files'])
    if spec.get('build_with_build_runner'):
        return sorted(files + list(generation.DART_AUTHORED))
    return files


def main():
    argparse.ArgumentParser(description=__doc__).parse_args()
    lock = toolchain.lock()
    errors = []
    with tempfile.TemporaryDirectory() as scratch:
        for language, spec in lock['outputs'].items():
            staging = Path(scratch) / (language + '-staging')
            generation.render(language, staging)
            fresh = Path(scratch) / (language + '-leaf')
            committed = ROOT / spec['target']
            if spec.get('build_with_build_runner'):
                generation.dart_leaf(committed, staging, fresh)
            else:
                fresh.mkdir(parents=True)
                generation.collect(language, staging, fresh)
            expected = _committed_expected(language, spec)
            produced = generation.relative_files(fresh)
            if produced != expected:
                errors.append(f'{language}: regenerated list {produced} != allowlist {expected}')
            committed_list = generation.relative_files(committed)
            if committed_list != expected:
                errors.append(f'{language}: committed list {committed_list} != '
                              f'allowlist plus authored helpers')
            for relative in spec['files']:
                left, right = fresh / relative, committed / relative
                if not right.is_file():
                    errors.append(f'{relative}: missing from {committed}')
                elif _content(left) != _content(right):
                    errors.append(f'{relative}: committed content differs from the pinned '
                                  'regeneration')
    for error in errors:
        print(error)
    if errors:
        raise SystemExit(1)
    print('DM history transport DTO leaves match the pinned regeneration.')


if __name__ == '__main__':
    main()
