"""HTTP outcome semantics against the isolated Collector and Tempo."""
import os
import unittest
import uuid

from .runtime_fixture import RuntimeDashboardFixture


@unittest.skipUnless(os.environ.get('TRACE_DASHBOARD_RUNTIME') == '1', 'isolated Tempo runtime opt-in required')
class HTTPRuntimeDashboardTest(RuntimeDashboardFixture):
    def test_06_preauth_errors_need_no_fake_identity(self):
        trace_id = uuid.uuid4().hex
        self.send([self.span(trace_id,uuid.uuid4().hex[:16],{'name':'auth.login','operation.failure_stage':'authentication'},error=True)],service='boohtacord-api',platform=None)
        self.eventually(lambda: self.assertTrue(trace_id in self.search(51,self.values())))

    def test_09_preauth_http_denials_are_visible_without_error_status(self):
        traces = {status: uuid.uuid4().hex for status in (401, 404, 429, 500)}
        spans = [self.span(trace_id, uuid.uuid4().hex[:16],
                 {'name': 'POST /api/v1/auth/login', 'http.route': 'POST /api/v1/auth/login',
                  'http.response.status_code': status}, error=status == 500)
                 for status, trace_id in traces.items()]
        self.send(spans, service='boohtacord-api', platform=None)

        def check():
            denials = self.search(62, self.values())
            throttled = self.search(63, self.values())
            errors = self.search(51, self.values())
            self.assertTrue({traces[401], traces[404]} <= denials)
            self.assertIn(traces[429], throttled)
            self.assertIn(traces[500], errors)
            self.assertFalse({traces[401], traces[404], traces[429]} & errors)
            self.assertNotIn(traces[500], denials | throttled)

        self.eventually(check)
