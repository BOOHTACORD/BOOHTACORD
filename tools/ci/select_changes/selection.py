"""One versioned ownership map for PR gates and server/native release impact."""
from fnmatch import fnmatchcase
import hashlib
import json
from pathlib import Path

ALL = frozenset({'contracts', 'backend', 'web', 'flutter', 'windows', 'server'})
SERVER = frozenset({'contracts', 'backend', 'web', 'server'})
MAP_PATH = Path(__file__).with_name('dependencies.json')
POLICY_PATHS = frozenset({'tools/ci/select_changes/dependencies.json',
                          'tools/ci/actual_acceptance/plan-v1.json',
                          'tools/ci/select_changes/selection.py', 'tools/ci/select_changes/run.py',
                          'tools/ci/actual_acceptance/plan.py'})


def dependency_map():
    raw = MAP_PATH.read_bytes()
    document = json.loads(raw)
    if document.get('version') != 1 or not document.get('rules'):
        raise ValueError('Unsupported or empty dependency map')
    for rule in document['rules']:
        if (not rule.get('paths') or not all(isinstance(p, str) and p for p in rule['paths'])
                or not set(rule.get('gates', [])).issubset(ALL - {'server'})
                or 'contracts' not in rule.get('gates', [])
                or type(rule.get('server')) is not bool or type(rule.get('native')) is not bool):
            raise ValueError('Invalid dependency rule')
    return document, hashlib.sha256(raw).hexdigest()


def valid_path(path):
    return (isinstance(path, str) and bool(path) and not path.startswith('/') and '\\' not in path
            and all(part not in ('', '.', '..') for part in path.split('/')))


def _explain(result, matches, reason, digest, trigger):
    """Project first-match evidence onto every gate of ALL; selection already happened in classify."""
    explanation = {}
    for gate in sorted(ALL):
        selected = gate in result['gates']
        if result['uncertain']:
            sources = [] if trigger is None else [{'path': trigger, 'pattern': None, 'map_sha256': digest}]
            explanation[gate] = {'selected': selected, 'reason': reason, 'sources': sources}
            continue
        records = {(path, next(p for p in rule['paths'] if fnmatchcase(path, p)))
                   for path, rule in matches
                   if gate in rule['gates'] or (gate == 'server' and rule['server'])}
        sources = [{'path': p, 'pattern': pat, 'map_sha256': digest} for p, pat in sorted(records)]
        why = 'baseline-required' if gate == 'contracts' else (
            'matching dependency rule' if selected else 'no matching rule')
        explanation[gate] = {'selected': selected, 'reason': why, 'sources': sources}
    return explanation


def classify(paths, *, explain=False):
    document, digest = dependency_map()
    chosen, server, native, uncertain = {'contracts'}, False, False, paths is None
    reason, matches, trigger = 'conservative: input absent', [], None
    for path in paths or []:
        rule = next((r for r in document['rules'] if valid_path(path)
                     and any(fnmatchcase(path, pattern) for pattern in r['paths'])), None)
        protected = isinstance(path, str) and path in POLICY_PATHS
        if rule is None or protected:
            uncertain = True
            trigger = path if isinstance(path, str) else None
            reason = ('conservative: selector policy changed' if protected
                      else 'conservative: invalid or unmapped path')
            break
        chosen.update(rule['gates'])
        server, native = server or rule['server'], native or rule['native']
        if explain:
            matches.append((path, rule))
    if uncertain:
        chosen, server, native = set(ALL), True, True
    elif server:
        chosen.add('server')
    result = {'gates': sorted(chosen), 'server_release_impact': server, 'native_release_impact': native,
              'map_version': document['version'], 'map_sha256': digest, 'uncertain': uncertain}
    if explain:
        result['explanation'] = _explain(result, matches, reason, digest, trigger)
    return result


def select(paths):
    return set(classify(paths)['gates'])
