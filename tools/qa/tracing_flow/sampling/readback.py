"""Read the same partial trace twice after the browser reports HTTP 202."""
import re
import time
from urllib.error import HTTPError, URLError

from ..kick_readback import read_trace
from ..kick_graph import _attrs, _hex, _spans
from .partial_graph import verify_client_only


def observe_client_only(receipt, markers, password):
    traceparent = receipt['recovery']['traceparent']
    if not re.fullmatch('00-[0-9a-f]{32}-[0-9a-f]{16}-01', traceparent):
        raise ValueError('invalid-traceparent')
    key = traceparent.split('-')[1]
    deadline = time.monotonic() + 55
    while time.monotonic() < deadline:
        try:
            duration = verify_client_only(receipt, markers, read_trace(key, password))
            break
        except URLError:
            time.sleep(2)
        except ValueError as exc:
            if str(exc) != 'incomplete-client-trace':
                raise
            time.sleep(2)
    else:
        raise RuntimeError('client-trace-unavailable')
    time.sleep(8)
    if verify_client_only(receipt, markers, read_trace(key, password)) != duration:
        raise RuntimeError('trace-changed-after-settle')
    return duration


def observe_unsampled(receipt, password):
    traceparent = receipt['recovery']['traceparent']
    if not re.fullmatch('00-[0-9a-f]{32}-[0-9a-f]{16}-00', traceparent):
        raise ValueError('wrong-sampling-decision')
    missing = traceparent.split('-')[1]
    control = receipt['samplingControl']
    if control['trace'] == missing or not re.fullmatch('[0-9a-f]{16}', control['parent']):
        raise ValueError('invalid-control')
    deadline = time.monotonic() + 55
    while time.monotonic() < deadline:
        try:
            spans = list(_spans(read_trace(control['trace'], password)))
            if any(span['service'] == 'boohtacord-api' and span['name'] == 'GET /api/v1/me'
                   and _hex(span['traceId']) == control['trace']
                   and _hex(span.get('parentSpanId')) == control['parent']
                   and _attrs(span).get('http.response.status_code') == 200 for span in spans):
                break
        except HTTPError as exc:
            if exc.code != 404:
                raise
        time.sleep(2)
    else:
        raise RuntimeError('sampled-control-unavailable')
    for _ in range(2):
        try:
            read_trace(missing, password)
        except HTTPError as exc:
            if exc.code != 404:
                raise
        else:
            raise RuntimeError('unexpected-sampled-recovery')
        time.sleep(5)
