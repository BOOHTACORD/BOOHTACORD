"""Retry short HTTP 429 responses when acquiring the pinned generator JAR."""
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

_DEFAULT_DELAYS = (2, 5, 12)
_MAX_TOTAL_SLEEP = 30


def open_download_response(url, timeout):
    """Return the original urllib response with at most 30 seconds of retry delay."""
    slept = 0
    for attempt in range(len(_DEFAULT_DELAYS) + 1):
        try:
            return urllib.request.urlopen(url, timeout=timeout)
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == len(_DEFAULT_DELAYS):
                raise
            delay = _retry_delay(error, _DEFAULT_DELAYS[attempt])
            if delay > _MAX_TOTAL_SLEEP - slept:
                raise
            error.close()
            time.sleep(delay)
            slept += delay


def _retry_delay(error, fallback):
    value = (error.headers.get('Retry-After') or '').strip() if error.headers else ''
    if value.isascii() and value.isdecimal():
        digits = value.lstrip('0')
        return int(digits or '0') if len(digits) <= 2 else _MAX_TOTAL_SLEEP + 1
    try:
        when = parsedate_to_datetime(value)
    except (TypeError, ValueError):
        return fallback
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)
    return max(0, (when - datetime.now(timezone.utc)).total_seconds())
