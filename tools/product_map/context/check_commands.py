_START_CHARS = frozenset(
    'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_'
)
_ALLOWED_CHARS = _START_CHARS | frozenset('.-')


def _safe_relative_path(path, prefix):
    remainder = path[len(prefix):]
    for component in remainder.split('/'):
        if not component or component[0] not in _START_CHARS:
            return None
        if any(character not in _ALLOWED_CHARS for character in component):
            return None
    return remainder


def targeted_commands(tests):
    """Local unit-test commands only; not hosted, installed, or physical acceptance."""
    web_paths = []
    flutter_paths = []
    entries = sorted({entry for entry in (tests or []) if isinstance(entry, str)})
    for path in entries:
        if path.startswith('clients/web/src/') and (
            path.endswith('.spec.ts') or path.endswith('.test.ts')
        ):
            relative = _safe_relative_path(path, 'clients/web/')
            if relative:
                web_paths.append(relative)
        elif path.startswith('clients/flutter/test/') and path.endswith('_test.dart'):
            relative = _safe_relative_path(path, 'clients/flutter/')
            if relative:
                flutter_paths.append(relative)
    commands = []
    if web_paths:
        commands.append({
            'cwd': '.',
            'argv': ['npm', '--prefix', 'clients/web', 'test', '--', *web_paths],
            'requires': ['Node.js', 'npm', 'installed Web dependencies'],
        })
    if flutter_paths:
        commands.append({
            'cwd': 'clients/flutter',
            'argv': ['flutter', 'test', '--no-pub', *flutter_paths],
            'requires': ['Flutter SDK', 'resolved Flutter dependencies'],
        })
    return commands
