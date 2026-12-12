"""Read-only scenario-context projection over registered sources; no inferred claims."""
from tools.ci.actual_acceptance.plan import select as actual_select
from tools.ci.preflight.inventory import git
from tools.ci.select_changes.selection import classify
from tools.product_map.context.check_commands import targeted_commands
from tools.product_map.context.source_state import capture
from tools.product_map.impact.analyze import analyze

REFERENCES = ('START_AGENT.md', 'docs/requirements/current.md')


def _parity_rows(registry):
    for group, document in registry.items():
        for row in document['parity']:
            yield group, row


def _registry_view(registry, parity_ids):
    wanted = set(parity_ids)
    groups, entrypoints, tests, verification = set(), {}, set(), []
    for group, row in _parity_rows(registry):
        if row['id'] not in wanted:
            continue
        groups.add(group)
        verification.append({'id': row['id'], 'status': row.get('status'),
                             'runtime': {name: detail.get('runtime')
                                         for name, detail in row['platforms'].items()}})
        for name, detail in row['platforms'].items():
            entrypoints[name] = detail['entrypoint']
            tests.update(detail.get('tests', []))
    native = set()
    for group in groups:
        native.update(registry[group].get('native_targets', []))
    return (sorted(groups), entrypoints, sorted(tests), sorted(native),
            sorted(verification, key=lambda item: item['id']))


def _dependency_components(by_id, direct_keys):
    seen, found, pending = set(direct_keys), {}, list(direct_keys)
    while pending:
        for dep in by_id[pending.pop()].get('depends_on', []):
            if dep not in seen:
                seen.add(dep)
                found[dep] = by_id[dep]
                pending.append(dep)
    return [{'id': found[key]['id'], 'paths': sorted(found[key]['paths']),
             'depends_on': sorted(found[key].get('depends_on', []))} for key in sorted(found)]


def _project_feature(curated, registry, feature_id):
    feature = next((item for item in curated['features'] if item['id'] == feature_id), None)
    if feature is None:
        raise ValueError(f'unknown feature: {feature_id}')
    components = {item['id']: item for item in curated['components']}
    groups, entrypoints, tests, native, verification = _registry_view(registry, feature['parity_ids'])
    return {'id': feature_id, 'title': feature.get('title', ''), 'registry_groups': groups,
            'scenario_context': feature.get('scenario_context'),
            'parity_ids': sorted(feature['parity_ids']), 'entrypoints': entrypoints,
            'tests': tests, 'native_targets': native, 'verification': verification,
            'components': [{'id': components[key]['id'], 'paths': sorted(components[key]['paths']),
                            'depends_on': sorted(components[key].get('depends_on', []))}
                           for key in feature['components']],
            'dependency_components': _dependency_components(components, feature['components']),
            'direct_dependencies': sorted(feature.get('depends_on', [])),
            'reverse_dependencies': sorted(item['id'] for item in curated['features']
                                           if feature_id in item.get('depends_on', []))}


def _applicable_tests(curated, registry, feature_ids):
    wanted = set(feature_ids)
    tests = set()
    for feature in curated['features']:
        if feature['id'] in wanted:
            _, _, scope_tests, native, _ = _registry_view(registry, feature['parity_ids'])
            tests.update(scope_tests)
            tests.update(native)
    return sorted(tests)


def _gaps(impact, requested):
    gaps = [f'unknown runtime path: {item}' for item in impact['unclassified_runtime_paths']]
    gaps += [f'unmapped path: {item}' for item in impact['other_paths']]
    gaps.append('Catalog coverage is incomplete. Verify gaps before drawing conclusions about '
                'ownership, impact or gate applicability.')
    if requested:
        gaps.append('the requested path list may not cover everything in a changing checkout')
    return gaps


def project_scenario_context(root, registry, curated, feature=None, paths=None, base=None):
    if bool(feature) == bool(paths):
        raise ValueError('select exactly one of --feature or --path')
    if paths and not base:
        raise ValueError('--base is required with --path')
    features = [_project_feature(curated, registry, feature)] if feature else []
    if base is None:
        base = git(root, 'rev-parse', 'HEAD').decode('ascii').strip()
    state = capture(root, base)
    requested = sorted(set(paths or []))
    observed = sorted(state['paths'])
    scope = sorted(set(requested) | set(observed))
    impact = analyze(scope, curated)
    feature_paths = {path for item in features for component in item['components'] + item['dependency_components']
                     for path in component['paths']}
    verification_paths = sorted(set(scope) | feature_paths)
    selection = classify(verification_paths)
    tested_features = set(impact['direct_features']) | set(impact['dependent_features'])
    tested_features.update(item['id'] for item in features)
    if requested:
        direct = analyze(requested, curated)['direct_features']
        features = [_project_feature(curated, registry, feature_id) for feature_id in direct]
    applicable_tests = _applicable_tests(curated, registry, tested_features)
    return {'coverage': impact['coverage'], 'mode': 'feature' if feature else 'path',
            'requested_feature': feature, 'requested_paths': requested,
            'observed_paths': observed, 'source_state': state, 'features': features,
            'impact': impact, 'gates': selection, 'verification_paths': verification_paths,
            'actual_acceptance': actual_select(None if selection['uncertain'] else verification_paths),
            'applicable_tests': applicable_tests, 'targeted_commands': targeted_commands(applicable_tests),
            'references': list(REFERENCES), 'gaps': _gaps(impact, bool(paths))}
