"""Rate-limited download recovery keeps the pinned JAR verification intact."""
import hashlib
import io
import tempfile
import unittest
from email.message import Message
from pathlib import Path
from unittest.mock import call, patch
from urllib.error import HTTPError

from . import download_response, toolchain


URL = 'https://repo1.maven.org/maven2/example.jar'


def failure(code=429, retry_after=None):
    headers = Message()
    if retry_after is not None:
        headers['Retry-After'] = retry_after
    return HTTPError(URL, code, 'synthetic', headers, io.BytesIO())


class DownloadResponseTests(unittest.TestCase):
    def fetch(self, effects):
        reader = patch.object(download_response.urllib.request, 'urlopen', side_effect=effects)
        sleeper = patch.object(download_response.time, 'sleep')
        return self.enterContext(reader), self.enterContext(sleeper)

    def test_exact_url_and_timeout_survive_short_rate_limits(self):
        first, second = failure(), failure(retry_after='7')
        response = io.BytesIO(b'pinned-content')
        reader, sleeper = self.fetch([first, second, response])
        self.assertIs(download_response.open_download_response(URL, 60), response)
        self.assertEqual(reader.call_args_list, [call(URL, timeout=60)] * 3)
        self.assertEqual(sleeper.call_args_list, [call(2), call(7)])
        self.assertTrue(first.fp.closed and second.fp.closed)

    def test_long_retry_after_preserves_failure(self):
        limited = failure(retry_after='300')
        reader, sleeper = self.fetch([limited])
        with self.assertRaises(HTTPError) as error:
            download_response.open_download_response(URL, 60)
        self.assertIs(error.exception, limited)
        reader.assert_called_once()
        sleeper.assert_not_called()

    def test_forbidden_never_retries(self):
        denied = failure(403)
        reader, sleeper = self.fetch([denied])
        with self.assertRaises(HTTPError) as error:
            download_response.open_download_response(URL, 60)
        self.assertIs(error.exception, denied)
        reader.assert_called_once()
        sleeper.assert_not_called()

    def test_retry_budget_preserves_last_failure(self):
        limits = [failure() for _ in range(4)]
        reader, sleeper = self.fetch(limits)
        with self.assertRaises(HTTPError) as error:
            download_response.open_download_response(URL, 60)
        self.assertIs(error.exception, limits[-1])
        self.assertEqual(reader.call_count, 4)
        self.assertEqual(sleeper.call_args_list, [call(2), call(5), call(12)])

    def test_past_date_and_invalid_header(self):
        expired = failure(retry_after='Wed, 21 Oct 2015 07:28:00 GMT')
        broken = failure(retry_after='-1')
        reader, sleeper = self.fetch([expired, broken, io.BytesIO()])
        download_response.open_download_response(URL, 60)
        self.assertEqual(reader.call_count, 3)
        self.assertEqual(sleeper.call_args_list, [call(0), call(5)])

    def test_cumulative_wait_cap(self):
        first, second = failure(retry_after='20'), failure(retry_after='11')
        reader, sleeper = self.fetch([first, second])
        with self.assertRaises(HTTPError) as error:
            download_response.open_download_response(URL, 60)
        self.assertIs(error.exception, second)
        self.assertEqual(reader.call_count, 2)
        sleeper.assert_called_once_with(20)

    def test_pin_still_controls_atomic_publish_after_rate_limit(self):
        content = b'valid fixture payload'
        pinned = hashlib.sha256(content).hexdigest()
        self.fetch([failure(), io.BytesIO(content), io.BytesIO(b'invalid')])
        with tempfile.TemporaryDirectory() as directory:
            good = Path(directory) / 'good.jar'
            bad = Path(directory) / 'bad.jar'
            generator = dict(url=URL, sha256=pinned)
            toolchain._download(generator, good)
            self.assertEqual(good.read_bytes(), content)
            with self.assertRaisesRegex(RuntimeError, 'sha256'):
                toolchain._download(generator, bad)
            self.assertEqual(list(Path(directory).iterdir()), [good])
