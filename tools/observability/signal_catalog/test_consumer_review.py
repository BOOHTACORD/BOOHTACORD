"""Classify source consumers without turning missing proof into a usage claim."""
import hashlib
import json
import unittest

from tools.observability.signal_catalog.consumer_review import DOCUMENTED_PRIVATE_OPERATIONS, classify


class ConsumerReviewTest(unittest.TestCase):
    def test_documented_private_operational_signal_is_classified_separately(self):
        signal = {
            'type': 'Gauge', 'scenario': 'auth', 'consumers': [],
            'source_name': 'voice_platform_auth_kdf_active',
            'delivery': {'transport': 'private-prometheus'},
        }
        review = classify(signal)
        self.assertEqual(review['category'], 'operational_only')
        self.assertIn('docs/runbooks/password-kdf-admission.md', review['operator_references'])
        self.assertIn('runtime', review['limitation'])
        self.assertEqual(classify({**signal, 'delivery': {'transport': 'OTLP'}})['category'],
                         'consumer_needed')
        self.assertEqual(classify({**signal, 'source_name': 'voice_platform_auth_kdf_unknown'})['category'],
                         'consumer_needed')
        self.assertEqual(classify({**signal, 'consumers': [{'panel': 7}]})['category'],
                         'declared_consumer')

    def test_catalog_health_is_documented_private_operation(self):
        names = ('reload_total', 'valid', 'last_load_success_timestamp_seconds', 'revision')
        for suffix in names:
            with self.subTest(suffix=suffix):
                signal = {
                    'scenario': 'desktop_update', 'consumers': [],
                    'source_name': 'voice_platform_client_release_catalog_' + suffix,
                    'delivery': {'transport': 'private-prometheus'},
                }
                review = classify(signal)
                self.assertEqual(review['category'], 'operational_only')
                self.assertEqual(review['operator_references'], ['docs/architecture/client-updates.md'])
                self.assertEqual(classify({**signal, 'delivery': {'transport': 'OTLP'}})['category'],
                                 'consumer_needed')

    def test_private_diagnostics_have_operator_guidance(self):
        cases = (
            ('voice_platform_login_failure_admission_total', 'auth', 'docs/runbooks/login-account-admission.md'),
            ('voice_platform_realtime_connection_ready_seconds', 'realtime', 'docs/observability/incident-signals.md'),
            ('voice_platform_voice_media_snapshot_success', 'voice', 'docs/observability/incident-signals.md'),
        )
        for name, scenario, reference in cases:
            review = classify({'source_name': name, 'scenario': scenario, 'consumers': [],
                               'delivery': {'transport': 'private-prometheus'}})
            self.assertEqual(review['category'], 'operational_only')
            self.assertIn(reference, review['operator_references'])

    def test_scoped_voice_event_consumer_is_discovered_without_claiming_unscoped_coverage(self):
        from .build import consumers
        matches = [c for c in consumers('app.voice.deafen.updated', 'span/event') if c.get('panel') == 26]
        self.assertEqual(len(matches), 1)
        self.assertIn('user and session', matches[0]['scope'])
        self.assertFalse(any(c.get('panel') == 26 for c in consumers('app.channel.created', 'span/event')))

    def test_declared_reference_does_not_imply_runtime_delivery(self):
        review = classify({'type': 'Counter', 'scenario': 'voice', 'consumers': [{'panel': 7}]})
        self.assertEqual(review['category'], 'declared_consumer')
        self.assertIn('runtime', review['limitation'])

    def test_critical_user_outcome_without_consumer_requires_review(self):
        review = classify({'type': 'span/event', 'scenario': 'voice', 'consumers': []})
        self.assertEqual(review['category'], 'consumer_needed')
        self.assertIn('external', review['limitation'])

    def test_unreferenced_other_signal_is_only_potentially_unused(self):
        review = classify({'type': 'Gauge', 'scenario': 'database', 'consumers': []})
        self.assertEqual(review['category'], 'potentially_unused')
        self.assertIn('not evidence for deletion', review['limitation'])

    def test_unknown_scenario_fails_closed_to_consumer_review(self):
        review = classify({'type': 'Counter', 'scenario': 'new_capability', 'consumers': []})
        self.assertEqual(review['category'], 'consumer_needed')

    def test_catalog_reviews_are_complete_and_do_not_claim_runtime_proof(self):
        from .build import ROOT, build, panels
        dashboards = {}
        signals = build()['signals']
        private_names = {
            signal['source_name'] for signal in signals
            if signal['delivery']['transport'] == 'private-prometheus'
        }
        self.assertTrue(set(DOCUMENTED_PRIVATE_OPERATIONS) <= private_names)
        for signal in signals:
            review = signal['consumer_review']
            self.assertIn(review['category'], {'declared_consumer', 'consumer_needed', 'potentially_unused',
                                               'operational_only'})
            self.assertTrue(review['limitation'])
            self.assertTrue(review['next_action'])
            self.assertEqual(bool(signal['consumers']), review['category'] == 'declared_consumer')
            self.assertEqual(signal['delivery']['runtime_status'], 'NOT_RUN')
            if review['category'] == 'operational_only':
                self.assertEqual(signal['delivery']['transport'], 'private-prometheus')
                self.assertTrue(review['operator_references'])
                for reference in review['operator_references']:
                    self.assertTrue((ROOT / reference).is_file(), reference)
            for producer in signal['producer']:
                path = ROOT / producer['path']
                actual = hashlib.sha256(path.read_text(encoding='utf-8').encode('utf-8')).hexdigest()
                self.assertEqual(producer['sha256'], actual, producer['path'])
            for consumer in signal['consumers']:
                path = ROOT / consumer['path']
                self.assertTrue(path.is_file(), consumer['path'])
                if 'panel' in consumer:
                    if path not in dashboards:
                        document = json.loads(path.read_text(encoding='utf-8'))
                        dashboards[path] = (document['uid'], {p['id'] for p in panels(document['panels'])})
                    uid, ids = dashboards[path]
                    self.assertEqual(uid, consumer['dashboard_uid'])
                    self.assertIn(consumer['panel'], ids)


if __name__ == '__main__':
    unittest.main()
