"""Read the build and three gain windows from one named Flutter test."""
import json

from .signal_check import validate_window


def measurements(stdout, engine):
    """Accept only aggregate counters printed by the named native integration test."""
    test = None
    passed = False
    windows = []
    ended = False
    build = None
    for line in stdout.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if not isinstance(event, dict):
            continue
        if event.get('type') == 'testStart':
            item = event.get('test', {})
            if item.get('name') == 'Windows microphone post-gain boundary on three live tracks':
                if test is not None:
                    raise RuntimeError('Multiple Windows probe attempts')
                test = item['id']
                passed = False
                windows = []
        if test is None or event.get('testID') != test:
            continue
        if ended:
            if event.get('type') in ('print', 'testDone', 'error'):
                raise RuntimeError('Unexpected late probe event')
            continue
        if event.get('type') == 'testDone':
            ended = True
            passed = (event.get('result') == 'success' and event.get('skipped') is False
                      and not event.get('hidden'))
        if event.get('type') != 'print':
            continue
        try:
            data = json.loads(event.get('message', ''))
        except (ValueError, TypeError):
            continue
        if not isinstance(data, dict) or data.get('engine') != engine:
            continue
        if 'build' in data:
            if build is not None or windows or not isinstance(data['build'], dict):
                raise RuntimeError('Unexpected Windows build evidence')
            build = data['build']
            continue
        windows.append(validate_window(data, windows[-1] if windows else None))
    if not passed or [w['gain'] for w in windows] != [100, 0, 100]:
        raise RuntimeError('Missing Windows gain measurements')
    if build is None:
        raise RuntimeError('Missing Windows build evidence')
    return windows, build
