"""Synthetic dashboard semantics against an isolated Collector and Tempo."""
import os
import unittest
import uuid

from .runtime_fixture import RuntimeDashboardFixture
from .http_runtime import HTTPRuntimeDashboardTest
from .noise_dashboard_runtime import NoiseDashboardRuntimeTest
from .audio_input_dashboard_runtime import AudioInputDashboardRuntimeTest
from .voice_disconnect_dashboard_runtime import VoiceDisconnectDashboardRuntimeTest
from .volume_preference_dashboard_runtime import VolumePreferenceDashboardRuntimeTest
from .rtp_dashboard_runtime import RtpDashboardRuntimeTest
from .realtime_reconnect_dashboard_runtime import RealtimeReconnectDashboardRuntimeTest


@unittest.skipUnless(os.environ.get('TRACE_DASHBOARD_RUNTIME') == '1', 'isolated Tempo runtime opt-in required')
class RuntimeDashboardTest(RuntimeDashboardFixture):
    def test_01_terminal_parent_excludes_complete_start_but_not_missing_parent(self):
        flow = uuid.uuid4().hex
        complete, incomplete = uuid.uuid4().hex, uuid.uuid4().hex
        root, child = uuid.uuid4().hex[:16], uuid.uuid4().hex[:16]
        terminal = self.attrs(**{'app.flow.id': flow, 'app.flow.record': 'terminal', 'app.flow.outcome': 'success'})
        start = dict(terminal, **{'app.flow.record': 'start', 'app.flow.outcome': 'unknown'})
        self.send([self.span(complete, root, terminal, duration=1_000_000_000), self.span(complete, child, start, parent=root),
                   self.span(incomplete, uuid.uuid4().hex[:16], start, parent=uuid.uuid4().hex[:16])])
        def check():
            result = self.search(42, self.values(flow=flow))
            self.assertTrue(incomplete in result, 'unmatched start must remain an incomplete observation')
            self.assertFalse(complete in result, 'stored terminal parent must exclude the complete start')
        self.eventually(check)
        self.assertFalse(self.search(42, self.values(flow=flow,outcome='failed')), 'missing terminal is not failed')

    def test_02_late_terminal_changes_quality_without_fabricating_failure(self):
        trace_id, root, flow = uuid.uuid4().hex, uuid.uuid4().hex[:16], uuid.uuid4().hex
        start = self.attrs(**{'app.flow.id': flow, 'app.flow.record': 'start'})
        self.send([self.span(trace_id, uuid.uuid4().hex[:16], start, parent=root)])
        self.eventually(lambda: self.assertTrue(trace_id in self.search(42, self.values(flow=flow))))
        terminal = dict(start, **{'app.flow.record': 'terminal', 'app.flow.outcome': 'success'})
        self.send([self.span(trace_id, root, terminal, duration=1_000_000_000)])
        def check():
            self.assertTrue(trace_id in self.search(41, self.values(flow=flow)))
            self.assertTrue({'start', 'terminal'} <= self.stored_records(trace_id))
        self.eventually(check)
        # Search evaluates partial storage blocks, while trace-ID lookup merges
        # them. A late root can leave a start candidate in another block. The
        # dashboard must say this, rather than report a missing terminal/failure.
        self.assertIn('searched storage block/window', self.panels[42]['description'])
        self.assertIn('not proof', self.panels[42]['description'])
        self.assertFalse(trace_id in self.search(43, self.values(flow=flow)))

    def test_03_short_single_span_and_distinct_outcomes_survive(self):
        flow = uuid.uuid4().hex
        expected = {}
        records = []
        for outcome in ('success','failed','timeout','rejected','cancelled','superseded'):
            trace_id = uuid.uuid4().hex
            expected[outcome] = trace_id
            attrs = self.attrs(**{'app.flow.id':flow,'app.flow.record':'terminal','app.flow.outcome':outcome})
            records.append(self.span(trace_id,uuid.uuid4().hex[:16],attrs,error=outcome in ('failed','timeout'),duration=1))
        self.send(records)
        def check():
            self.assertEqual(len(self.search(41,self.values(flow=flow))),6)
            self.assertEqual(len(self.search(43,self.values(flow=flow))),2)
            self.assertEqual(len(self.search(50,self.values(flow=flow))),3)
        self.eventually(check)

    def test_04_visits_and_accounts_do_not_mix(self):
        flow = uuid.uuid4().hex
        this, other_visit, other_user = [uuid.uuid4().hex for _ in range(3)]
        attrs = self.attrs(**{'app.flow.id':flow,'app.flow.record':'terminal','app.flow.outcome':'success'})
        self.send([self.span(this,uuid.uuid4().hex[:16],attrs),
                   self.span(other_visit,uuid.uuid4().hex[:16],dict(attrs,**{'app.visit.id':uuid.uuid4().hex})),
                   self.span(other_user,uuid.uuid4().hex[:16],dict(attrs,**{'user.id':'qa513-other-'+uuid.uuid4().hex}))])
        def check():
            result = self.search(41,self.values(flow=flow))
            self.assertTrue(this in result)
            self.assertFalse(other_visit in result)
            self.assertFalse(other_user in result)
        self.eventually(check)

    def test_05_api_observed_media_keeps_windows_platform_and_session(self):
        trace_id, media = uuid.uuid4().hex,uuid.uuid4().hex
        attrs = {'name':'media.sample','user.id':self.user,'session.id':self.session,
                 'app.media.session.id':media,'client.platform':'windows','media.platform':'windows_native',
                 'media.direction':'receiver','media.state':'playing','media.bitrate_kbps':321.5,
                 'media.rtt_ms':24.0,'media.measurement_source':'client_webrtc'}
        self.send([self.span(trace_id,uuid.uuid4().hex[:16],attrs)],service='boohtacord-api',platform=None)
        values = self.values(visit='$__all',flow='$__all',media=media,platform='windows',producer='boohtacord-api')
        self.eventually(lambda: self.assertTrue(trace_id in self.search(34,values)))
        self.assertFalse(self.search(34,dict(values,platform='web')))
        self.assertFalse(self.search(34,dict(values,media=uuid.uuid4().hex)))

    def test_07_identityless_workers_only_appear_under_all_identity(self):
        trace_id, flow = uuid.uuid4().hex,uuid.uuid4().hex
        self.send([self.span(trace_id,uuid.uuid4().hex[:16],{'name':'voice.sfu_revocation.attempt','app.flow.id':flow,'app.worker.attempt':1,'app.worker.result':'sfu_api_ack'})],service='boohtacord-api',platform=None)
        all_values = self.values(user='$__all',session='$__all',visit='$__all',flow=flow)
        self.eventually(lambda: self.assertTrue(trace_id in self.search(44,all_values)))
        self.assertFalse(self.search(44,self.values(flow=flow)))

    def test_08_legacy_client_needs_no_new_platform_or_version_attribute(self):
        trace_id, flow = uuid.uuid4().hex,uuid.uuid4().hex
        attrs = self.attrs(**{'app.flow.id':flow,'app.flow.record':'terminal','app.flow.outcome':'success'})
        del attrs['app.client.version']
        self.send([self.span(trace_id,uuid.uuid4().hex[:16],attrs)],platform=None)
        self.eventually(lambda: self.assertTrue(trace_id in self.search(41,self.values(flow=flow,platform='web'))))
        self.assertFalse(self.search(41,self.values(flow=flow,client_version='1.0.47+82')))


if __name__ == '__main__':
    unittest.main()
