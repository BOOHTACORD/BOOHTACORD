"""Reviewed recent synthetic regression scenarios."""
VISUALS = tuple(
    f'admin-search-{scale}-{inset}.png'
    for scale in (1.0, 1.3, 2.0) for inset in (0.0, 300.0)
) + ('search-scope-48dp.png', 'revoked-image-pending-false.png',
     'revoked-image-pending-true.png', 'dm-attachment-send-jpeg.png',
     'dm-attachment-send-gif.png', 'issue582-android-landscape-ime.png',
     'issue582-iOS-landscape-ime.png', 'android-noise-retry-menu-390.png')

# Desktop connection, participant actions, volume and voice closure fixtures.
VISUALS += tuple(
    f'status-{width}-{phase}.png'
    for width in (1008, 1440)
    for phase in ('joining', 'reconnecting', 'listener')
) + tuple(
    f'actions-{entry}.png' for entry in ('tree', 'card', 'members', 'viewer', 'large')
) + tuple(
    f'volume-{state}.png' for state in ('initial', 'muted', 'restored', 'warning')
) + ('closure.png',)

# Android screen-service stop, app startup and notification retry states.
VISUALS += ('android-stop-retry.png', 'startup-retry.png', 'notification-retry.png')
