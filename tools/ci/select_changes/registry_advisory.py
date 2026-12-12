"""Source-bound read-only advisory for #878: the authoritative observation plus registry_targets advice.
Binds advice to the observed source (immutable head blobs or the verified working copy), confirms final
added tests against that source, and withholds runnable candidates on any drift or unreadable input.
Never sets hosted jobs and never executes tests."""
import argparse
import json
import subprocess
from pathlib import Path

from tools.ci.preflight.fingerprint import snapshot
from tools.ci.preflight.inventory import git, inventory
from tools.ci.select_changes.advisory_explanations import ci_identity, explanations
from tools.ci.select_changes.registry_shadow import REGISTRY, _show, _working, observe
from tools.ci.select_changes.registry_targets import registry_targets
from tools.product_map.catalog.curated import load_curated_catalog
from tools.product_map.catalog.history import read_previous_catalog
from tools.product_map.catalog.resolve import resolve_catalog
from tools.product_map.serialization.strict_json import parse_record

EMPTY = {'features': [], 'components': []}

def _withhold(report, reason):
    """Conservative advice preserving the incoming authoritative scope."""
    return {'mode': 'conservative', 'reason': reason, 'scenarios': [], 'candidate_paths': [],
            'added_tests': [], 'removed_tests': [], 'proposed_gates': sorted(report['legacy_gates']),
            'proposed_acceptance': report['actual_acceptance']}

def _added(advice, name):
    return sorted({t for s in advice['scenarios'] if s['comparison'] == name
                   for p in s['platforms'].values() for t in p['addedTests']})

def _blobs(root, sha, candidates):
    if not candidates:
        return True, None
    data = git(root, 'ls-tree', '-z', sha, '--', *candidates)
    found = set()
    for entry in filter(None, data.split(b'\0')):
        header, _, path = entry.partition(b'\t')
        mode, kind, _ = header.split()
        if kind == b'blob' and mode in (b'100644', b'100755'):
            found.add(path.decode('utf-8', errors='strict'))
    missing = [p for p in candidates if p not in found]
    return (not missing), (f'added test is not a regular blob at {sha}: {missing[0]}' if missing else None)

def _files(root, candidates):
    base = Path(root).resolve()
    for name in candidates:
        path = Path(root, name)
        if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(base):
            return False, f'added test is not a regular file in the checkout: {name}'
    return True, None

def _proceed(root, report, source):
    if source == 'head':
        head = report['head']
        raw = _show(root, f'{head}:{REGISTRY}')
        if raw is None:
            return _withhold(report, 'registry blob unreadable at the observed head'), [], None
        catalog = resolve_catalog(read_previous_catalog(root, head), parse_record(raw))
        advice = registry_targets(report, catalog)
        if advice['mode'] != 'scope':
            if git(root, 'rev-parse', 'HEAD').decode('ascii').strip() != head:
                return _withhold(report, 'head moved after the observation'), [], None
            return advice, [], None
        candidates = _added(advice, 'base_to_head')
        verified, reason = _blobs(root, head, candidates)
        if git(root, 'rev-parse', 'HEAD').decode('ascii').strip() != head:
            return _withhold(report, 'head moved after the observation'), [], None
        return advice, (candidates if verified else []), reason
    changes = inventory(root, report['base'])
    fingerprint = snapshot(root, changes)
    if fingerprint != report['fingerprint']:
        return _withhold(report, 'working scope drifted before reading'), [], None
    raw = _working(root, [])
    if raw is None:
        return _withhold(report, 'working registry is unreadable'), [], None
    catalog = load_curated_catalog(root, parse_record(raw))
    advice = registry_targets(report, catalog)
    candidates = _added(advice, 'base_to_working') if advice['mode'] == 'scope' else []
    verified, reason = _files(root, candidates)
    latest = inventory(root, report['base'])
    if latest != changes or snapshot(root, latest) != fingerprint:
        return _withhold(report, 'working scope drifted after reading'), [], None
    if advice['mode'] != 'scope':
        return advice, [], None
    return advice, (candidates if verified else []), reason

def advisory(root, base, source):
    """Read-only: authoritative observation, source-bound advice, verified runnable added tests."""
    report = observe(root, base, source)
    result = {'observation': report, 'advice': None, 'runnable_added_tests': [], 'reason': None}
    if report['conservative'] or report['reason'] or report['legacy_uncertain'] or not report['applicable']:
        result['advice'] = registry_targets(report, EMPTY)
        return result
    try:
        result['advice'], result['runnable_added_tests'], result['reason'] = _proceed(root, report, source)
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError):
        result['advice'] = _withhold(report, 'cannot bind the source-bound catalog')
    return result

def main():
    parser = argparse.ArgumentParser(description='Read-only source-bound registry advisory (#878).')
    parser.add_argument('--base', required=True, help='exact 40-character base commit hash')
    parser.add_argument('--source', choices=('head', 'working'), default='working')
    parser.add_argument('--explain', action='store_true', help='add verified read-only explanations')
    args = parser.parse_args()
    digest = ci_identity() if args.explain else None
    result = advisory(Path.cwd(), args.base, args.source)
    if args.explain:
        result['explanations'] = explanations(result, digest)
    print(json.dumps(result, indent=2, ensure_ascii=True))
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
