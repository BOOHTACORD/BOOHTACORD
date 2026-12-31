"""Pass only validated public Firebase app options and relay pin to Flutter."""
import argparse
import base64
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.parse import urlsplit

FIELDS = {'NOTIFICATION_NAMESPACE', 'NOTIFICATION_RELAY_ORIGIN', 'NOTIFICATION_RELAY_PUBLIC_KEY',
          'FIREBASE_API_KEY', 'FIREBASE_APP_ID', 'FIREBASE_SENDER_ID', 'FIREBASE_PROJECT_ID'}


def unique(pairs):
    values = dict(pairs)
    if len(values) != len(pairs):
        raise ValueError
    return values


def decode(raw, *, debug):
    try:
        values = json.loads(raw, object_pairs_hook=unique)
        if not isinstance(values, dict) or set(values) != FIELDS:
            raise ValueError
        if not all(isinstance(v, str) and re.fullmatch(r'[!-~]{1,256}', v) for v in values.values()):
            raise ValueError
        url = urlsplit(values['NOTIFICATION_RELAY_ORIGIN'])
        encoded = values['NOTIFICATION_RELAY_PUBLIC_KEY']
        pin = base64.b64decode(encoded + '=', altchars=b'-_', validate=True)
        sender = values['FIREBASE_SENDER_ID']
        if (values['NOTIFICATION_NAMESPACE'] != ('staging' if debug else 'production')
                or not url.hostname or not re.fullmatch(r'(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}', url.hostname)
                or url.port is not None or len(pin) != 32 or not any(pin)
                or base64.urlsafe_b64encode(pin).decode().rstrip('=') != encoded
                or not re.fullmatch(r'\d+', sender)
                or not re.fullmatch('1:' + sender + ':android:[a-f0-9]+', values['FIREBASE_APP_ID'])
                or not re.fullmatch(r'AIza[A-Za-z0-9_-]{35}', values['FIREBASE_API_KEY'])
                or not re.fullmatch(r'[a-z][a-z0-9-]*[a-z0-9]', values['FIREBASE_PROJECT_ID'])):
            raise ValueError
        origin = 'https://' + url.hostname
        if origin != values['NOTIFICATION_RELAY_ORIGIN']:
            raise ValueError
        return dict(values, NOTIFICATION_ANDROID_ENABLED='true')
    except (ValueError, RecursionError):
        raise ValueError('Invalid Android push configuration') from None


def configuration(*, debug, official):
    raw = os.environ.get('ANDROID_PUSH_CONFIG', '')
    if not raw and official:
        raise ValueError('Set ANDROID_PUSH_CONFIG to public client options or explicitly disabled')
    if not raw or raw == 'disabled':
        return None
    return decode(raw, debug=debug)


def check(*, allow_disabled=False):
    config = configuration(debug=False, official=True)
    if not config and not allow_disabled:
        raise ValueError('Android remote push explicitly disabled')
    print('Android remote push configuration valid' if config else 'Android remote push explicitly disabled')


@contextmanager
def arguments(*, debug, official=False):
    config = configuration(debug=debug, official=official)
    if not config:
        print('Android remote push disabled')
        yield ()
        return
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / 'push.json'
        path.write_text(json.dumps(config), encoding='utf-8')
        print('Android remote push configured for ' + config['NOTIFICATION_NAMESPACE'])
        yield ('--dart-define-from-file=' + str(path),)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Validate ANDROID_PUSH_CONFIG without building or signing an APK')
    parser.add_argument('--allow-disabled', action='store_true', help='Accept an explicit disabled release')
    try:
        check(allow_disabled=parser.parse_args().allow_disabled)
    except ValueError as error:
        raise SystemExit(str(error)) from None
