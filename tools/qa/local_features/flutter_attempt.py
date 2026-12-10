"""Read bounded Flutter native attempt evidence from a local machine artifact."""
import hashlib
from pathlib import Path

from .flutter_attempt_protocol import FlutterAttemptError, _asserted, _events

MAX_ARTIFACT_BYTES = 8 * 1024 * 1024
OUTCOMES = ('passed', 'failed', 'skipped')
SCHEMA = 'flutter-attempt-evidence/v2'
META_EVENTS = ('start', 'allSuites', 'suite', 'group')
RESULTS = ('success', 'failure', 'error')


def _sha256(data):
    return hashlib.sha256(data).hexdigest()


def _build(raw, exit_code):
    names, outcomes, hidden, seen_names = {}, {}, set(), set()
    errors, prints, done = {}, {}, None
    for event in _events(raw):
        kind = event.get('type')
        if done is not None and kind != 'done':
            raise FlutterAttemptError('event after terminal')
        if kind == 'testStart':
            test = event.get('test')
            identity = test.get('id') if isinstance(test, dict) else None
            name = test.get('name') if isinstance(test, dict) else None
            if identity is None or not isinstance(name, str):
                raise FlutterAttemptError('malformed testStart')
            if str(identity) in names:
                raise FlutterAttemptError('duplicate test identity')
            names[str(identity)] = name
        elif kind in ('print', 'error'):
            identity = str(event.get('testID'))
            if identity not in names:
                raise FlutterAttemptError('generic infra error')
            if kind == 'error' and identity in hidden:
                raise FlutterAttemptError('hidden setup failure')
            (errors if kind == 'error' else prints).setdefault(identity, []).append(event)
        elif kind == 'testDone':
            identity = str(event.get('testID'))
            if identity not in names or identity in outcomes:
                raise FlutterAttemptError('unknown or duplicate terminal test identity')
            result = event.get('result')
            if result not in RESULTS or type(event.get('hidden')) is not bool or type(event.get('skipped')) is not bool:
                raise FlutterAttemptError('malformed testDone')
            if event['hidden']:
                if result != 'success':
                    raise FlutterAttemptError('hidden setup failure')
                hidden.add(identity)
                outcomes[identity] = 'skipped' if event['skipped'] else 'passed'
            else:
                if names[identity] in seen_names:
                    raise FlutterAttemptError('duplicate visible test name')
                seen_names.add(names[identity])
                if event['skipped']:
                    if result != 'success':
                        raise FlutterAttemptError('malformed testDone')
                    outcomes[identity] = 'skipped'
                elif result == 'success':
                    outcomes[identity] = 'passed'
                elif _asserted(identity, errors, prints):
                    outcomes[identity] = 'failed'
                else:
                    raise FlutterAttemptError('generic infra error')
        elif kind == 'done':
            if done is not None:
                raise FlutterAttemptError('duplicate terminal event')
            success, elapsed = event.get('success'), event.get('time')
            if not isinstance(success, bool) or type(elapsed) is not int or elapsed < 0:
                raise FlutterAttemptError('malformed done event')
            done = event
        elif kind not in META_EVENTS:
            raise FlutterAttemptError('unknown event')
    if done is None:
        raise FlutterAttemptError('missing terminal event')
    if any(identity not in outcomes for identity in names):
        raise FlutterAttemptError('unsettled test record')
    if any(outcomes.get(identity) != 'failed' for identity in errors):
        raise FlutterAttemptError('generic infra error')
    if done['success'] != (exit_code == 0):
        raise FlutterAttemptError('exit/event status mismatch')
    visible = [identity for identity in outcomes if identity not in hidden]
    failed = [identity for identity in visible if outcomes[identity] == 'failed']
    executed = [identity for identity in visible if outcomes[identity] != 'skipped']
    if not executed:
        raise FlutterAttemptError('no visible executed tests')
    if bool(failed) != (not done['success']):
        raise FlutterAttemptError('status inconsistent')
    counts = {'total': len(outcomes), 'hidden': len(hidden), 'visible': len(visible),
              'executed': len(executed), 'failed': len(failed),
              'passed': sum(1 for identity in visible if outcomes[identity] == 'passed'),
              'skipped': sum(1 for identity in visible if outcomes[identity] == 'skipped')}
    tests = sorted(({'test_sha256': _sha256(names[identity].encode('utf-8')), 'outcome': outcomes[identity]}
                    for identity in visible), key=lambda entry: entry['test_sha256'])
    return {'schema': SCHEMA, 'artifact_sha256': _sha256(raw), 'exit_code': exit_code,
            'success': done['success'], 'elapsed_ms': done['time'], 'counts': counts, 'tests': tests}


def read_attempt(path, exit_code, max_bytes=MAX_ARTIFACT_BYTES):
    if not isinstance(exit_code, int) or isinstance(exit_code, bool) or exit_code not in (0, 1):
        raise FlutterAttemptError('invalid exit code')
    if type(max_bytes) is not int or not 1 <= max_bytes <= MAX_ARTIFACT_BYTES:
        raise FlutterAttemptError('invalid size bound')
    try:
        with Path(path).open('rb') as artifact:
            raw = artifact.read(max_bytes + 1)
    except OSError as error:
        raise FlutterAttemptError('artifact unreadable') from error
    if len(raw) > max_bytes:
        raise FlutterAttemptError('artifact exceeds size bound')
    try:
        return _build(raw, exit_code)
    except UnicodeDecodeError as error:
        raise FlutterAttemptError('artifact is not UTF-8 text') from error
