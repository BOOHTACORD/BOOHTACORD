"""Validate the explicitly incomplete curated voice catalog slice."""
import json

from .curated import load_curated_catalog
from .resolve import resolve_catalog
from .validation import validate_catalog


def _add_external_component_dependencies(root, registry, components):
    local_ids = {row['id'] for row in components}
    pending = {ref for row in components for ref in row.get('depends_on', [])} - local_ids
    if not pending:
        return

    full = load_curated_catalog(root, registry)
    by_id = {row['id']: row for row in full['components']}
    included = {}
    while pending:
        identifier = pending.pop()
        component = by_id[identifier]
        included[identifier] = component
        pending.update(set(component.get('depends_on', [])) - local_ids - included.keys())
    components.extend(included[key] for key in sorted(included))


def load_voice_slice(root, registry):
    directory = root / 'product-map/features/voice'
    curated = {'features': [], 'components': []}
    for path in sorted(directory.glob('*.yaml')):
        if not path.resolve().is_relative_to(directory.resolve()):
            raise ValueError('voice catalog path leaves slice')
        document = json.loads(path.read_text(encoding='utf-8'))
        for key in curated:
            curated[key].extend(document[key])
    actual = resolve_catalog(curated, registry)
    all_ids = {row['id'] for group in registry.values() for row in group['parity']}
    covered = {ref for feature in actual['features'] for ref in feature['parity_ids']}
    if not covered <= all_ids:
        raise ValueError('unknown parity ID in voice slice')
    _add_external_component_dependencies(root, registry, actual['components'])
    validate_catalog(actual, root, covered)
    return actual
