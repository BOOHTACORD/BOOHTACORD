"""Generate bounded synthetic OTLP batches for the disposable queue fixture."""
import json
import secrets
import time
from urllib.request import build_opener, ProxyHandler, Request

from ..tempo_outage.tempo_control import docker, owned_container, state

RECEIVER = 'http://127.0.0.1:25118/v1/traces'
TARGET = '4318/tcp'
BATCH_SIZE = 512
MAX_BATCHES = 138


def fixture_port(stack, role, target, port):
    identifier = owned_container(stack, role)
    if state(identifier) != 'true/false':
        raise RuntimeError('fixture container must be running')
    if docker('port', identifier, target) != f'127.0.0.1:{port}':
        raise RuntimeError('fixture port ownership mismatch')
    return identifier


def request_body(sequence, now):
    trace = secrets.token_hex(16)
    spans = [
        {'traceId': trace, 'spanId': f'{sequence * BATCH_SIZE + index + 1:016x}',
         'name': 'qa.queue.fill', 'kind': 1,
         'startTimeUnixNano': str(now - 1000), 'endTimeUnixNano': str(now)}
        for index in range(BATCH_SIZE)
    ]
    return json.dumps({'resourceSpans': [{
        'resource': {'attributes': [{'key': 'service.name', 'value': {'stringValue': 'qa-queue-pressure'}}]},
        'scopeSpans': [{'scope': {'name': 'qa-local'}, 'spans': spans}],
    }]}, separators=(',', ':')).encode('ascii')


def send_until(stack, pressure, *, timeout=18):
    fixture_port(stack, 'collector', TARGET, 25118)
    tempo = owned_container(stack, 'tempo')
    opener = build_opener(ProxyHandler({}))
    deadline = time.monotonic() + min(timeout, 18)
    for count in range(1, MAX_BATCHES + 1):
        if time.monotonic() >= deadline or (count % 8 == 1 and state(tempo) != 'true/true'):
            raise RuntimeError('fixture queue pressure budget ended')
        body = request_body(count, time.time_ns())
        request = Request(RECEIVER, body, {'Content-Type': 'application/json'}, method='POST')
        with opener.open(request, timeout=1.5) as response:
            if response.status != 200:
                raise RuntimeError('fixture OTLP request failed')
            reply = json.loads(response.read(4096))
            if int(reply.get('partialSuccess', {}).get('rejectedSpans', '0')) != 0:
                raise RuntimeError('fixture OTLP receiver rejected spans')
        if count % 4 == 0 or count == MAX_BATCHES:
            snapshot = pressure()
            if snapshot is not None:
                return count, snapshot
    raise RuntimeError('fixture exporter did not show saturation within bounded batches')
