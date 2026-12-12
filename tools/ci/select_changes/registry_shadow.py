"""Read-only Git and registry scope comparison for #878."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

from tools.ci.actual_acceptance.plan import select as select_acceptance
from tools.ci.preflight.fingerprint import snapshot
from tools.ci.preflight.inventory import git, inventory
from tools.ci.select_changes.registry_diff import registry_diff
from tools.ci.select_changes.selection import ALL, POLICY_PATHS, classify

REGISTRY = 'tools/qa/local_features/features.json'
MAX_BYTES = 4_000_000  # mirrors the bounded strict_json parser input limit
COMMIT = re.compile(r'[0-9a-fA-F]{40}')

def _show(root, spec):
    try:
        blob = git(root, 'rev-parse', '--verify', spec).decode('ascii').strip()
        if not COMMIT.fullmatch(blob) or int(git(root, 'cat-file', '-s', blob)) > MAX_BYTES:
            return None
        return git(root, 'cat-file', 'blob', blob)
    except (OSError, ValueError, subprocess.CalledProcessError):
        return None

def _working(root, reasons):
    path = Path(root) / REGISTRY
    if (path.is_symlink() or not path.is_file()
            or not path.resolve().is_relative_to(Path(root).resolve())):
        reasons.append('working-copy registry is missing, symlinked, or outside the checkout')
        return None
    with path.open('rb') as stream:
        data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        reasons.append('registry exceeds the bounded parser input size')
        return None
    return data

def _cmp(before, after):
    if before is None or after is None:
        return {'mode': 'conservative', 'reason': 'registry input missing', 'scenarios': []}
    return registry_diff(before, after)

def observe(root, base, source='working'):
    report = {'source': source, 'base': base, 'merge_base': None, 'head': None, 'fingerprint': None,
              'changed_paths': [], 'applicable': False, 'comparisons': {}, 'legacy_gates': sorted(ALL),
              'legacy_uncertain': True, 'actual_acceptance': None, 'conservative': True, 'reason': None}
    if source not in ('head', 'working') or not COMMIT.fullmatch(base or ''):
        report['reason'] = 'invalid source identity: expected head|working and an exact 40-character base hash'
        return report
    reasons = []
    try:
        head = git(root, 'rev-parse', 'HEAD').decode('ascii').strip()
        changes = inventory(root, base)
        initial = snapshot(root, changes) if source == 'working' else None
        if not all(COMMIT.fullmatch(value) for value in (changes['base_commit'], changes['merge_base'], head)):
            reasons.append('invalid source identity')
        scope = changes['committed'] if source == 'head' else changes['paths']
        applicable = REGISTRY in scope
        report.update(merge_base=changes['merge_base'], head=head, changed_paths=scope, applicable=applicable)
        before = after = staged = working = None
        if applicable:
            before = _show(root, f"{changes['merge_base']}:{REGISTRY}")
            after = _show(root, f'{head}:{REGISTRY}')
            if before is None: reasons.append('registry missing at the exact merge-base')
            if after is None: reasons.append('registry missing at HEAD')
            if source == 'head':
                report['comparisons'] = {'base_to_head': _cmp(before, after)}
            else:
                staged = _show(root, f':{REGISTRY}')
                working = _working(root, reasons)
                report['comparisons'] = {'base_to_head': _cmp(before, after), 'head_to_index': _cmp(after, staged),
                                         'index_to_working': _cmp(staged, working), 'base_to_working': _cmp(before, working)}
        if source == 'head':
            digest = hashlib.sha256(changes['merge_base'].encode('ascii') + b'\0' + head.encode('ascii') + b'\0')
            digest.update(hashlib.sha256(before or b'').digest() + hashlib.sha256(after or b'').digest())
            report['fingerprint'] = digest.hexdigest()
        else:
            report['fingerprint'] = initial
        drift = git(root, 'rev-parse', 'HEAD').decode('ascii').strip() != head
        if source == 'working':
            latest = inventory(root, base)
            drift = drift or latest != changes or snapshot(root, latest) != initial
        if drift:
            reasons.append('source drift during the observation')
            report['comparisons'] = {}
        try:
            classified = classify(None if drift else scope)
            planned = select_acceptance(None if classified['uncertain'] else scope)
        except (OSError, ValueError, KeyError, TypeError):
            classified = {'gates': sorted(ALL), 'uncertain': True}
            planned = None
            reasons.append('legacy gate or acceptance map unavailable')
        report.update(legacy_uncertain=classified['uncertain'], legacy_gates=classified['gates'],
                      actual_acceptance=planned)
        if set(scope) & POLICY_PATHS:
            reasons.append('protected policy change')
        elif classified['uncertain'] and not drift:
            reasons.append('uncertain legacy scope')
    except (OSError, UnicodeError, ValueError, KeyError, TypeError, subprocess.CalledProcessError) as error:
        report['reason'] = f'cannot determine scope ({type(error).__name__})'
        return report
    reasons.extend(item['reason'] for item in report['comparisons'].values() if item['mode'] == 'conservative')
    report['conservative'] = bool(reasons)
    report['reason'] = '. '.join(([f'{REGISTRY} is outside the selected scope'] if not applicable else []) + reasons) or None
    return report

def main():
    parser = argparse.ArgumentParser(description='Read-only registry semantic diagnostic (#878).')
    parser.add_argument('--base', required=True, help='exact 40-character base commit hash')
    parser.add_argument('--source', choices=('head', 'working'), default='working')
    args = parser.parse_args()
    print(json.dumps(observe(Path.cwd(), args.base, args.source), indent=2, ensure_ascii=True))
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
