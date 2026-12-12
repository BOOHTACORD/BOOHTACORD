"""Decode the Flutter test protocol without exposing diagnostic payloads."""
import json

WRAPPER = 'Test failed. See exception logs above.'
MARKERS = ('Expected:', 'Actual:')


class FlutterAttemptError(Exception):
    """The artifact cannot be accepted as evidence for one attempt."""


def _asserted(identity, errors, prints):
    for event in errors.get(identity, ()):
        payload = event.get('error')
        flag = event.get('isFailure')
        if not isinstance(flag, bool) and isinstance(payload, dict):
            flag = payload.get('isFailure')
        if flag is True:
            return True
        summary = payload if isinstance(payload, str) else ''
        if not summary and isinstance(payload, dict):
            summary = next((payload[key] for key in ('message', 'description', 'summary')
                            if isinstance(payload.get(key), str)), '')
        if summary.startswith(WRAPPER) and any(all(marker in item['message'] for marker in MARKERS)
                                               for item in prints.get(identity, ())
                                               if isinstance(item.get('message'), str)):
            return True
    return False


def _service_notification(event):
    if not isinstance(event, list) or len(event) != 1 or not isinstance(event[0], dict):
        return False
    item = event[0]
    params = item.get('params')
    return (set(item) == {'event', 'params'} and item['event'] == 'test.startedProcess'
            and isinstance(params, dict) and set(params) == {'vmServiceUri'}
            and (params['vmServiceUri'] is None or isinstance(params['vmServiceUri'], str)))


def _events(raw):
    seen_event = False
    for line in raw.decode('utf-8-sig').splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            event = json.loads(line)
        except ValueError:
            event = None
        if isinstance(event, dict):
            seen_event = True
            yield event
        elif not _service_notification(event) and (seen_event or line[0] in '{['):
            raise FlutterAttemptError('malformed JSON event line')
