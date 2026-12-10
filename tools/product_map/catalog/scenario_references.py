"""Validate declared scenario references against tracked authority files."""

from tools.product_map.serialization.strict_json import parse_record

PREFIXES = (('decision_paths', 'docs/adr/'),
            ('contract_paths', 'contracts/'),
            ('evidence_paths', 'evidence/'))


def _values(scenario, field, feature_id):
    values = scenario.get(field)
    if not isinstance(values, list) or (field == 'requirement_ids' and not values):
        raise ValueError(f'{feature_id}: malformed {field}')
    return values


def _reference_path(root, value, prefix, feature_id, field):
    if not isinstance(value, str) or not value:
        raise ValueError(f'{feature_id}: malformed {field} reference: {value!r}')
    parts = value.split('/')
    if '\\' in value or ':' in value or any(part in ('', '.', '..') for part in parts):
        raise ValueError(f'{feature_id}: unsafe {field} reference: {value}')
    if not value.startswith(prefix):
        raise ValueError(f'{feature_id}: {field} reference outside {prefix}: {value}')
    candidate = root.joinpath(*parts).resolve()
    if not candidate.is_relative_to(root.resolve()) or not candidate.is_file():
        raise ValueError(f'{feature_id}: missing {field} reference: {value}')


def _tracked(root, relative):
    return parse_record((root / relative).read_bytes())


def validate_scenario_references(root, features):
    declared = [(item['id'], item['scenario_context'])
                for item in features if 'scenario_context' in item]
    if not declared:
        return
    requirements = _tracked(root, 'backlog/approved-requirements.json')
    approved = set(requirements['requirement_ids'])
    manifest = _tracked(root, 'docs/requirements/manifest.json')
    active = set(manifest['active_decisions'])
    statuses = {row['path']: row['status'] for row in manifest['decisions']}
    for feature_id, scenario in declared:
        if not isinstance(scenario, dict):
            raise ValueError(f'{feature_id}: malformed scenario_context')
        for identifier in _values(scenario, 'requirement_ids', feature_id):
            if not isinstance(identifier, str) or identifier not in approved:
                raise ValueError(f'{feature_id}: unknown requirement_ids '
                                 f'reference: {identifier}')
        for field, prefix in PREFIXES:
            for value in _values(scenario, field, feature_id):
                _reference_path(root, value, prefix, feature_id, field)
        for value in _values(scenario, 'decision_paths', feature_id):
            if value not in active or statuses.get(value) != 'accepted':
                raise ValueError(f'{feature_id}: decision_paths reference is not an '
                                 f'active accepted decision: {value}')
