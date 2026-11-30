"""Reject stale or proposed decisions used as current requirements authority."""
import re
from .sources import links, text

STATUSES = {'accepted', 'proposed', 'superseded', 'partially-superseded'}


def validate(root, manifest):
    records = manifest['decisions']
    by_path = {item['path']: item for item in records}
    if len(by_path) != len(records):
        raise ValueError('Duplicate decision path')
    for path, item in by_path.items():
        status = item['status']
        content = text(root, path)
        if status not in STATUSES or not re.search(
                rf'^Requirements-Status: {re.escape(status)}$', content, re.M):
            raise ValueError(f'Decision status does not match ADR header: {path}')
        links(root, path, content)
        older, newer = item['supersedes'], item['superseded_by']
        if bool(newer) != (status in {'superseded', 'partially-superseded'}):
            raise ValueError(f'Decision replacement status is inconsistent: {path}')
        for field, targets, reverse in (('supersedes', older, 'superseded_by'),
                                        ('superseded_by', newer, 'supersedes')):
            for target in targets:
                if target == path or target not in by_path or path not in by_path[target][reverse]:
                    raise ValueError(f'Unresolved or nonreciprocal decision replacement: {path} {field}')
                if field == 'superseded_by' and by_path[target]['status'] not in {'accepted', 'partially-superseded'}:
                    raise ValueError(f'Decision replacement must be accepted: {target}')
    for path in manifest['active_decisions']:
        status = by_path.get(path, {}).get('status', 'unregistered')
        if status not in {'accepted', 'partially-superseded'}:
            raise ValueError(f'Current active decision is {status}: {path}')
    expected = {path for path, item in by_path.items() if item['status'] in {'accepted', 'partially-superseded'}}
    if set(manifest['active_decisions']) != expected:
        raise ValueError('Current active decision set is incomplete')
    visiting, visited = set(), set()

    def visit(path):
        if path in visiting:
            raise ValueError(f'Cyclic decision replacement: {path}')
        if path in visited:
            return
        visiting.add(path)
        for target in by_path[path]['superseded_by']:
            visit(target)
        visiting.remove(path)
        visited.add(path)

    for path in by_path:
        visit(path)
    return len(records)
