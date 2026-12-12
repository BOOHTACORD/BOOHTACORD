"""Regenerate the committed DM history transport DTO leaves in place."""
import argparse
import shutil
import tempfile
from pathlib import Path

from . import generation, toolchain


def _assemble_leaf(language, spec, staging, scratch):
    """Assemble and validate one language leaf in scratch; publish nothing yet.

    The Dart build runs away from the committed tree, so a failed pub/build can
    never leave the worktree with new models but stale or missing ``.g.dart``
    parts. Every leaf is validated here, before any language is published, so a
    Dart failure cannot leave earlier languages half-updated either.
    """
    leaf = Path(scratch) / (language + '-leaf')
    if spec.get('build_with_build_runner'):
        generation.dart_leaf(toolchain.ROOT / spec['target'], staging, leaf)
        expected = sorted(spec['files'] + list(generation.DART_AUTHORED))
    else:
        generation.collect(language, staging, leaf)
        expected = sorted(spec['files'])
    produced = generation.relative_files(leaf)
    if produced != expected:
        raise RuntimeError(f'{language} leaf assembled {produced} != {expected}; '
                           'the committed leaves were left untouched')
    return leaf


def main():
    argparse.ArgumentParser(description=__doc__).parse_args()
    lock = toolchain.lock()
    jar = toolchain.jar()
    version = toolchain.generator_version(jar)
    if version != lock['generator']['version']:
        raise RuntimeError(f'OpenAPI Generator {version} != pinned '
                           f'{lock["generator"]["version"]}')
    print(f'OpenAPI Generator {version}: {jar}')
    with tempfile.TemporaryDirectory() as scratch:
        scratch = Path(scratch)
        stagings = {language: generation.render(language, scratch / language)
                    for language in lock['outputs']}
        leaves = {language: _assemble_leaf(language, spec, stagings[language], scratch)
                  for language, spec in lock['outputs'].items()}
        # Publication is a separate phase after every leaf is assembled and
        # validated: it copies exactly the allowlisted files of all languages.
        for language, spec in lock['outputs'].items():
            target = toolchain.ROOT / spec['target']
            for relative in spec['files']:
                destination = target / relative
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(leaves[language] / relative, destination)
            print(f'{language}: {len(spec["files"])} files -> {spec["target"]}')


if __name__ == '__main__':
    main()
