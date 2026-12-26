"""Finite public checkpoints of the two migrated Flutter fixture suites."""

SECTIONS = ('guild', 'members', 'roles', 'channels', 'audit', 'media', 'readiness')
STATES = {
    'flutter-topology-create-desktop-1440x900@2x': 'ready',
    'flutter-topology-destructive-desktop-1440x900@2x': 'confirmation',
    'flutter-screen-share-mobile-ime-2x-393x852': 'ready',
    'flutter-topology-create-busy': 'busy',
    'flutter-topology-archive': 'confirmation',
}
for channel in ('text', 'voice'):
    for state in ('menu', 'stale', 'accepted'):
        STATES[f'flutter-topology-{channel}-{state}'] = state
for section in SECTIONS:
    for size in ('mobile-393x852', 'mobile-large-text-393x852', 'desktop-1440x900'):
        STATES[f'flutter-admin-{section}-{size}'] = 'ready'
    for state in ('loading', 'error'):
        STATES[f'flutter-admin-{section}-{state}'] = state
for section in ('members', 'audit', 'media', 'channels'):
    STATES[f'flutter-admin-{section}-empty'] = 'empty'
for state in ('current', 'dirty', 'conflict'):
    STATES[f'flutter-admin-members-{state}'] = state

PARTS = ('png', 'actions.json', 'semantics.json')
SUFFIXES = (*PARTS, 'manifest.json')
FILES = tuple(f'{key}.{suffix}' for key in STATES for suffix in SUFFIXES)


def geometry(key):
    if key.startswith('flutter-screen-'):
        return 'android', [393, 852], 2, 2
    if '-mobile-' in key:
        return 'android', [393, 852], 3, 2 if '-large-text-' in key else 1
    return 'windows', [1440, 900], 2, 1
