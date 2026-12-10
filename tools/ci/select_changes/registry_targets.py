# QWEN_REGISTRY_TARGET_ANCHOR
"""Pure advisory for #878: registry shadow deltas through the existing ownership and CI maps.
Consumes a ``registry_shadow.observe()`` report and the caller-supplied validated product-map catalog;
no discovery, file access, or gate mutation; unproven ownership keeps the incoming authoritative scope."""
from tools.ci.actual_acceptance.plan import select as select_acceptance
from tools.ci.select_changes.registry_diff import PLATFORMS
from tools.ci.select_changes.registry_shadow import REGISTRY
from tools.ci.select_changes.selection import ALL, POLICY_PATHS, classify, valid_path
from tools.product_map.impact.analyze import analyze

REQUIRED = frozenset({'source', 'base', 'merge_base', 'head', 'fingerprint', 'changed_paths', 'applicable',
                      'comparisons', 'legacy_gates', 'legacy_uncertain', 'actual_acceptance', 'conservative', 'reason'})
FINAL = {'head': ('base_to_head',), 'working': ('base_to_head', 'head_to_index', 'index_to_working', 'base_to_working')}

class _Stop(ValueError):
    """Internal conservative verdict carrying its reason."""

def _safe(value):
    return valid_path(value) and ':' not in value and value.isprintable()

def _paths(value):
    return isinstance(value, list) and all(_safe(item) for item in value)

def _commit(value, size):
    return isinstance(value, str) and len(value) == size and all(char in '0123456789abcdefABCDEF' for char in value)

def _validate_row(row):
    if (not isinstance(row, dict) or not {'group', 'id', 'platforms'} <= set(row)
            or not isinstance(row['group'], str) or not row['group'] or not isinstance(row['id'], str) or not row['id']
            or not isinstance(row['platforms'], dict) or not row['platforms'] or not set(row['platforms']) <= set(PLATFORMS)):
        raise ValueError('scenario identity or platforms are malformed')
    for entry in row['platforms'].values():
        if (not isinstance(entry, dict) or not {'oldEntrypoint', 'newEntrypoint', 'addedTests', 'removedTests'} <= set(entry)
                or not _safe(entry['oldEntrypoint']) or not _safe(entry['newEntrypoint'])
                or not _paths(entry['addedTests']) or not _paths(entry['removedTests'])):
            raise ValueError('scenario platform entry is malformed')

def _validate(report):
    if (not isinstance(report, dict) or not REQUIRED <= set(report) or not isinstance(report['comparisons'], dict)
            or type(report['applicable']) is not bool or type(report['conservative']) is not bool
            or type(report['legacy_uncertain']) is not bool):
        raise ValueError('report shape or flags are malformed')
    legacy = report['legacy_gates']
    if not _paths(report['changed_paths']) or not isinstance(legacy, list) or not all(isinstance(gate, str) for gate in legacy):
        raise ValueError('report content is malformed')

def _validate_delta(report):
    commits = (('base', 40), ('merge_base', 40), ('head', 40), ('fingerprint', 64))
    if (report['source'] not in ('head', 'working') or set(report['comparisons']) != set(FINAL[report['source']])
            or not all(_commit(report[key], size) for key, size in commits)):
        raise ValueError('source identity or comparison scope is malformed')
    for item in report['comparisons'].values():
        if (not isinstance(item, dict) or not {'mode', 'reason', 'scenarios'} <= set(item)
                or item['mode'] not in ('scope', 'unchanged', 'conservative') or not isinstance(item['scenarios'], list)
                or bool(item['scenarios']) != (item['mode'] == 'scope')):
            raise ValueError('comparison content is malformed')
        for row in item['scenarios']:
            _validate_row(row)

def _owners(catalog, sid):
    if not all(isinstance(f['parity_ids'], list) for f in catalog['features']):
        raise _Stop('catalog parity_ids are malformed')
    return [f['id'] for f in catalog['features'] if sid in f['parity_ids']]

def _resolve(row, catalog, name):
    owners = _owners(catalog, row['id'])
    if len(owners) != 1:
        raise _Stop(f"scenario {row['id']} has {len(owners)} feature owners, expected exactly one")
    owner, platforms = owners[0], {}
    for pname, entry in row['platforms'].items():
        for endpoint in (entry['oldEntrypoint'], entry['newEntrypoint']):
            direct = analyze([endpoint], catalog)['direct_features']
            if direct != [owner]:
                raise _Stop(f'endpoint {endpoint} of scenario {row["id"]} maps to {direct}, not to {owner}')
        platforms[pname] = {'oldEntrypoint': entry['oldEntrypoint'], 'newEntrypoint': entry['newEntrypoint'],
                            'addedTests': list(entry['addedTests']), 'removedTests': list(entry['removedTests'])}
    return {'comparison': name, 'group': row['group'], 'id': row['id'], 'feature': owner, 'platforms': platforms}

def _conservative(report, reason):
    data = report if isinstance(report, dict) else {}
    legacy, changed, acceptance = data.get('legacy_gates'), data.get('changed_paths'), data.get('actual_acceptance')
    gates = sorted(legacy) if isinstance(legacy, list) and all(isinstance(gate, str) for gate in legacy) else sorted(ALL)
    ambient = sorted(set(changed) - {REGISTRY}) if _paths(changed) else []
    return {'mode': 'conservative', 'reason': reason, 'scenarios': [], 'candidate_paths': ambient,
            'added_tests': [], 'removed_tests': [], 'proposed_gates': gates,
            'proposed_acceptance': acceptance if isinstance(acceptance, dict) else None}

def registry_targets(report, catalog):
    try:
        _validate(report)
        if report['conservative'] or report['reason'] or report['legacy_uncertain']:
            raise _Stop(report['reason'] or 'conservative registry report')
        if not report['applicable']:
            raise _Stop('registry is outside the selected scope')
        _validate_delta(report)
        ambient = sorted(set(report['changed_paths']) - {REGISTRY})
        if set(report['changed_paths']) & POLICY_PATHS:
            raise _Stop('protected policy change in the changed scope')
        scenarios, added, removed = [], set(), set()
        for name, item in sorted(report['comparisons'].items()):
            if item['mode'] == 'conservative':
                raise _Stop(f"conservative comparison {name}: {item['reason']}")
            for row in item['scenarios']:
                scenarios.append(_resolve(row, catalog, name))
                added.update(t for entry in row['platforms'].values() for t in entry['addedTests'])
                removed.update(t for entry in row['platforms'].values() for t in entry['removedTests'])
        if ambient and (unknown := analyze(ambient, catalog)['unclassified_runtime_paths']):
            raise _Stop(f'unknown ambient runtime input: {unknown[0]}')
        proposal = sorted(set(ambient) | added | removed | {v for s in scenarios for e in s['platforms'].values()
                           for v in (e['oldEntrypoint'], e['newEntrypoint'])})
        classified, planned = classify(proposal), select_acceptance(proposal)
        if classified['uncertain'] or planned['uncertain']:
            raise _Stop('ambient scope is unknown to the existing CI maps')
        reason = 'registry delta validated through feature ownership and the CI maps' if scenarios else 'no registry changes detected'
        return {'mode': 'scope' if scenarios else 'unchanged', 'reason': reason, 'scenarios': scenarios,
                'candidate_paths': proposal, 'added_tests': sorted(added), 'removed_tests': sorted(removed),
                'proposed_gates': classified['gates'], 'proposed_acceptance': planned}
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        return _conservative(report, str(error) if isinstance(error, _Stop) else f'malformed inputs ({type(error).__name__})')
