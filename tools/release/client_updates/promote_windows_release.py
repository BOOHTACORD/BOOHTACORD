"""Create one compare-and-swap Windows update catalog candidate."""
import argparse
import json
from pathlib import Path

from tools.release.client_updates.catalog import load, mutate
from tools.release.windows_promotion import intent, signed
from tools.release.client_updates.windows_release_verification import verify_release


def promote(catalog_path, expected_revision, release, archive, manifest, checksums, repository,
            *, envelope=None):
    target = verify_release(release, archive, manifest, checksums, repository)
    has_package = any(row.get('name', '').endswith('.nupkg') for row in release.get('assets', []))
    if signed.supported(target) or has_package or envelope is not None:
        if repository != signed.REPO:
            raise ValueError('Only the official Windows publisher repository is supported')
        target['install_artifact'] = envelope
        value = signed.authenticated(target)
        signed.published(release, value)
        signed.check_package(Path(archive).parent / signed.installer_name(target['version']), value)
    path = Path(catalog_path)
    before = load(path)
    if before['catalog_revision'] != expected_revision:
        raise ValueError('catalog revision changed')
    row = intent.entry(before)
    if row.get('target') != target:
        intent.check_transition(row.get('target'), target)
    return mutate(path, expected_revision, intent.KEY, "published", target)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--expected-revision", type=int, required=True)
    parser.add_argument("--release", type=Path, required=True)
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--checksums", type=Path, required=True)
    parser.add_argument("--repository", required=True)
    parser.add_argument("--envelope", type=Path, help="Owner-signed public JSON for the adjacent full NUPKG")
    args = parser.parse_args()
    updated = promote(args.catalog, args.expected_revision, json.loads(args.release.read_text()),
                      args.archive, args.manifest, args.checksums, args.repository,
                      envelope=json.loads(args.envelope.read_bytes()) if args.envelope else None)
    if updated["catalog_revision"] == args.expected_revision:
        print(f"Windows target is already current at catalog revision {args.expected_revision}.")
    else:
        print(f"Windows update candidate created at catalog revision {updated['catalog_revision']}.")


if __name__ == "__main__":
    main()
