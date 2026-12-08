"""Shared isolated Tempo runtime fixture for dashboard semantics tests."""
import json
import os
import pathlib
import time
import unittest
import urllib.parse
import urllib.request
import uuid

from tools.qa.trace_queries.check_trace_queries import panels, private_endpoint, render_query


ROOT = pathlib.Path(__file__).resolve().parents[3]


def loopback(value):
    endpoint = private_endpoint(value)
    if urllib.parse.urlsplit(endpoint).hostname not in ('127.0.0.1', 'localhost', '::1'):
        raise ValueError('synthetic writes require the isolated loopback QA stack')
    return endpoint


class RuntimeDashboardFixture(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.collector = loopback(os.environ.get('TRACE_QA_COLLECTOR_URL', 'http://127.0.0.1:14318'))
        cls.tempo = loopback(os.environ.get('TRACE_QA_TEMPO_URL', 'http://127.0.0.1:13200'))
        cls.dashboard = json.loads((ROOT/'docker/observability/dashboards/traces.json').read_text(encoding='utf-8'))
        cls.panels = {p['id']: p for p in panels(cls.dashboard['panels'])}
        cls.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        cls.user = 'qa513-'+uuid.uuid4().hex
        cls.session = uuid.uuid4().hex
        cls.visit = uuid.uuid4().hex

    def setUp(self):
        # Tempo rejects timestamps outside its ingestion slack. A long suite
        # must not reuse one old setup timestamp for later independent cases.
        self.at = time.time_ns()-5_000_000_000

    def values(self, **overrides):
        values = {v['name']: '$__all' for v in self.dashboard['templating']['list']}
        values.update(user=self.user, session=self.session, visit=self.visit)
        values.update(overrides)
        return values

    def attrs(self, **extra):
        values = {'app.schema.version': 1, 'user.id': self.user, 'session.id': self.session,
                  'app.visit.id': self.visit, 'app.flow.id': uuid.uuid4().hex,
                  'app.flow.name': 'message.send', 'app.flow.attempt': 1,
                  'app.flow.stage': 'intent', 'app.flow.outcome': 'unknown',
                  'app.provenance': 'client_observed', 'app.client.version': '1.0.47+82'}
        values.update(extra)
        return values

    def span(self, trace_id, span_id, attrs, parent=None, error=False, duration=1_000_000):
        result = {'traceId': trace_id, 'spanId': span_id, 'name': attrs.get('name', 'message.send'),
                  'kind': 1, 'startTimeUnixNano': str(self.at), 'endTimeUnixNano': str(self.at+duration),
                  'attributes': [self.attribute(k,v) for k,v in attrs.items() if k != 'name'],
                  'status': {'code': 2 if error else 0}}
        if parent:
            result['parentSpanId'] = parent
        return result

    @staticmethod
    def attribute(key, value):
        kind = 'boolValue' if isinstance(value, bool) else 'intValue' if isinstance(value, int) else 'doubleValue' if isinstance(value, float) else 'stringValue'
        return {'key': key, 'value': {kind: str(value) if kind == 'intValue' else value}}

    def send(self, spans, service='boohtacord-web', platform='web', resource_extra=None):
        attrs = {'service.name': service}
        if platform:
            attrs['client.platform'] = platform
        if resource_extra:
            attrs.update(resource_extra)
        body = {'resourceSpans': [{'resource': {'attributes': [self.attribute(k,v) for k,v in attrs.items()]},
                  'scopeSpans': [{'scope': {'name': 'boohtacord/qa513-dashboard'}, 'spans': spans}]}]}
        request = urllib.request.Request(self.collector+'/v1/traces', json.dumps(body).encode(),
                                         {'Content-Type': 'application/json'}, method='POST')
        with self.opener.open(request, timeout=5) as response:
            self.assertEqual(response.status, 200)

    def search_query(self, query, start=None, end=None):
        now = int(time.time())
        params = urllib.parse.urlencode({'q': query, 'start': start if start is not None else now-900,
                                         'end': end if end is not None else now+1, 'limit': 500, 'spss': 50})
        with self.opener.open(self.tempo+'/api/search?'+params, timeout=10) as response:
            self.assertEqual(response.status, 200)
            return json.load(response).get('traces', [])

    def search(self, panel_id, values):
        query = render_query(self.panels[panel_id]['targets'][0]['query'], values)
        return {r['traceID'].lower().zfill(32) for r in self.search_query(query)}

    def stored_records(self, trace_id):
        request = urllib.request.Request(self.tempo+'/api/traces/'+trace_id,
                                         headers={'Accept': 'application/json'})
        with self.opener.open(request, timeout=10) as response:
            body = json.load(response)
        found = set()
        def visit(node):
            if isinstance(node, dict):
                if node.get('key') == 'app.flow.record':
                    found.add(node.get('value', {}).get('stringValue'))
                for value in node.values():
                    visit(value)
            elif isinstance(node, list):
                for value in node:
                    visit(value)
        visit(body)
        return found

    def eventually(self, assertion, timeout=35):
        deadline = time.monotonic()+timeout
        while True:
            try:
                assertion()
                return
            except AssertionError:
                if time.monotonic() >= deadline:
                    raise
                time.sleep(.25)
