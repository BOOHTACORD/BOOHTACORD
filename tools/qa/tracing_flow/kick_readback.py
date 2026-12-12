"""Read the disposable audit/outbox and both stored traces without printing identifiers."""
import json
import re
import time
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, ProxyHandler, build_opener

from tools.qa.client_lifecycle.services import output
from .kick_graph import _hex, _spans, verify_graph

GRAFANA = 'http://127.0.0.1:24300'
PROXY = GRAFANA + '/api/datasources/proxy/uid/boohtacord_tempo/api/'
QUERY = """SELECT json_build_object('actor',a.actor_user_id,'target',a.target_user_id,
 'cause',r.trace_cause,'attempts',r.attempt_count,'completed',r.completed_at IS NOT NULL,
 'emitted',r.notification_emitted_at IS NOT NULL)
 FROM voice_sfu_revocations r JOIN voice_leases v ON v.id=r.lease_id
 JOIN audit_events a ON a.event_type='VOICE_LEASE_KICKED'
 AND a.metadata->>'lease_id'=r.lease_id::text AND a.target_user_id=v.user_id
 WHERE v.revocation_reason='KICK'"""


class LocalOnly(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def sql(stack, statement):
    return output('docker', 'exec', stack.owner + '-db', 'psql', '-U', 'qa', '-d', 'qa',
                  '-At', '-v', 'ON_ERROR_STOP=1', '-c', statement)


def get(path):
    opener = build_opener(ProxyHandler({}), LocalOnly())
    with opener.open(PROXY + path, timeout=4) as response:
        return json.load(response)


def read_trace(identifier, password):
    if not re.fullmatch('[0-9a-f]{1,32}', identifier):
        raise ValueError('invalid trace key')
    doc = get('traces/' + identifier.zfill(32))
    raw = json.dumps(doc)
    if password in raw or 'bearer ' in raw.lower() or 'authorization' in raw.lower():
        raise RuntimeError('sensitive trace content')
    return doc


def linked_worker(documents, cause):
    matches = []
    for doc in documents:
        for span in _spans(doc):
            if span.get('name') != 'voice.sfu_revocation.attempt':
                continue
            for link in span.get('links', []):
                if (_hex(link.get('traceId')) == cause['trace_id']
                        and _hex(link.get('spanId')) == cause['span_id']):
                    matches.append(doc)
    if len(matches) > 1:
        raise RuntimeError('duplicate attempts for command')
    if not matches:
        raise ValueError('worker-link-not-visible')
    return matches[0]


def verify(stack, receipt):
    search = 'search?' + urlencode({'q': '{ name = "voice.sfu_revocation.attempt" }'})
    deadline = time.monotonic() + 55
    failure = 'no worker trace'
    while time.monotonic() < deadline:
        try:
            hits = get(search).get('traces', [])
            if hits:
                row = json.loads(sql(stack, QUERY))
                if row['attempts'] > 1:
                    raise RuntimeError('duplicate outbox attempts')
                trace = read_trace(receipt['traceparent'].split('-')[1], stack.password)
                docs = [read_trace(hit['traceID'], stack.password) for hit in hits]
                worker = linked_worker(docs, row['cause'])
                verify_graph(receipt, row, trace, worker)
                print(f'Worker traces found: {len(docs)}, linked: 1, outbox attempts: 1')
                return
        except URLError:
            failure = 'Grafana read unavailable'
        except ValueError as exc:
            failure = str(exc) if re.fullmatch('[a-z-]+', str(exc)) else 'invalid readback'
        time.sleep(2)
    raise RuntimeError(failure)
