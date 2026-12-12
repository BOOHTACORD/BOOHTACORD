from unittest import TestCase
from unittest.mock import Mock,patch
from tools.qa.ws_session.peer_failure import PeerOperationFailure
from .media_connect import recover_peer


def transient(**changes):
    value=dict(kind='ConnectionError',phase='signal-connect',reason=6,http_status=500)
    value.update(changes)
    return PeerOperationFailure(value)


class RecoveryTests(TestCase):
    def setUp(self):
        self.now=0
        self.clock=patch('tools.qa.dependency_outage.media_connect.time.monotonic',side_effect=lambda:self.now)
        self.delay=patch('tools.qa.dependency_outage.media_connect.time.sleep',side_effect=self.sleep)
        self.clock.start();self.delay.start();self.addCleanup(self.clock.stop);self.addCleanup(self.delay.stop)
        self.credential=Mock(return_value={'url':'owned','token':'memory-only'})

    def sleep(self,seconds):self.now+=seconds

    def test_transient_signal_failure_reacquires_credential_then_requires_real_success(self):
        peer=Mock();peer.ask.side_effect=[transient(),{'connected':True}]
        self.assertEqual(recover_peer(peer,self.credential),(2,1.0))
        self.assertEqual(self.credential.call_count,2)
        self.assertEqual(peer.ask.call_count,2)

    def test_nontransient_and_unknown_assertions_are_not_repeated(self):
        for error in [transient(http_status=401),transient(http_status=403),transient(http_status=429),
                      transient(reason=3),transient(phase='publish-data'),AssertionError('original failure')]:
            peer=Mock();peer.ask.side_effect=error
            with self.subTest(error=type(error).__name__),self.assertRaises(AssertionError):
                recover_peer(peer,self.credential)
            self.assertEqual(peer.ask.call_count,1)

    def test_credential_denial_is_outside_transient_signal_recovery(self):
        peer=Mock();self.credential.side_effect=AssertionError('credential denied')
        with self.assertRaises(AssertionError):recover_peer(peer,self.credential)
        peer.ask.assert_not_called();self.assertEqual(self.credential.call_count,1)

    def test_four_attempt_limit_is_not_a_test_retry_until_green(self):
        peer=Mock();peer.ask.side_effect=transient()
        with self.assertRaises(PeerOperationFailure):recover_peer(peer,self.credential)
        self.assertEqual(peer.ask.call_count,4)
        self.assertEqual(self.credential.call_count,4)
        self.assertEqual(self.now,3)

    def test_false_connection_and_late_success_cannot_pass(self):
        peer=Mock();peer.ask.return_value={'connected':False}
        with self.assertRaises(AssertionError):recover_peer(peer,self.credential)
        self.assertEqual(peer.ask.call_count,1)
        def late(*args,**kwargs):self.now+=25;return {'connected':True}
        peer.ask.side_effect=late
        with self.assertRaises(AssertionError):recover_peer(peer,self.credential)

    def test_expired_budget_never_starts_another_connection(self):
        peer=Mock()
        def denied_late(*args,**kwargs):self.now+=25;raise transient()
        peer.ask.side_effect=denied_late
        with self.assertRaises(PeerOperationFailure):recover_peer(peer,self.credential)
        self.assertEqual(peer.ask.call_count,1)
