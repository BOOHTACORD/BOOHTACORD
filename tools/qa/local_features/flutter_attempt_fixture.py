"""Fail-closed evidence semantics for the bounded Flutter attempt reader."""
import hashlib
import json
import tempfile
from pathlib import Path

from . import flutter_attempt

WRAPPER = 'Test failed. See exception logs above.'
ASSERTION = 'Expected: false\n  Actual: <true>'
NAMES = ['renders the roster', 'plays the tone', 'shows the badge', 'mutes the guild',
         'loads the channel', 'joins the call', 'leaves the call']


def event(kind, **fields):
    return json.dumps({'type': kind, **fields})


def start(identity, name):
    return event('testStart', test={'id': identity, 'name': name})


def done(identity, result='success', hidden=False, skipped=False):
    return event('testDone', testID=identity, result=result, hidden=hidden, skipped=skipped)


def terminal(success, elapsed=4321):
    return event('done', success=success, time=elapsed)


def failing(identity, name):
    return [start(identity, name),
            event('print', testID=identity, message=ASSERTION),
            event('error', testID=identity, error={'message': WRAPPER, 'stackTrace': '#0 main'}, isFailure=False),
            done(identity, result='error')]


META = [event('start', time=0),
        json.dumps([{'event': 'test.startedProcess', 'params': {'vmServiceUri': 'private-vm-uri'}}]), event('allSuites', count=1),
        json.dumps([{'event': 'test.startedProcess', 'params': {'vmServiceUri': None}}]),
        event('suite', suite={'id': 1, 'platform': 'vm', 'path': 'test/x_test.dart'}),
        event('group', group={'id': 2, 'suiteID': 1, 'name': 'pilot group'})]


def rows(lines):
    return ('\n'.join(lines) + '\n').encode('utf-8')


def protocol(lines, success, blank=False):
    body = ['Building test/x_test.dart...'] + ([''] if blank else []) + META + lines
    if blank:
        body.append('')
    body.append(terminal(success))
    return rows(body)


def pilot_bytes(failed, first=1, blank=True, reversed_blocks=False):
    blocks = [failing(first + index, name) if index < failed else [start(first + index, name), done(first + index)]
              for index, name in enumerate(NAMES)]
    blocks += [[start(first + 7, '(setUpAll)'), done(first + 7, hidden=True)],
               [start(first + 8, '(tearDownAll)'), done(first + 8, hidden=True)]]
    if reversed_blocks:
        blocks = blocks[::-1]
    return protocol([line for block in blocks for line in block], failed == 0, blank=blank)


def digest(name):
    return hashlib.sha256(name.encode('utf-8')).hexdigest()


def digests(report):
    return {entry['test_sha256']: entry['outcome'] for entry in report['tests']}


class FlutterAttemptFixture:
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)

    def artifact(self, data, name='attempt.jsonl'):
        path = self.directory / name
        path.write_bytes(data)
        return path

    def rejects(self, data, message, exit_code=1, name='rejected.jsonl', **options):
        with self.assertRaisesRegex(flutter_attempt.FlutterAttemptError, message):
            flutter_attempt.read_attempt(self.artifact(data, name), exit_code, **options)
