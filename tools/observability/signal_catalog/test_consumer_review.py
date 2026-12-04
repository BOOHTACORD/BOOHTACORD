"""Classify source consumers without turning missing proof into a usage claim."""
import hashlib
import json
import unittest

from tools.observability.signal_catalog.consumer_review import classify


class ConsumerReviewTest(unittest.TestCase):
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
        for signal in build()['signals']:
            review = signal['consumer_review']
            self.assertIn(review['category'], {'declared_consumer', 'consumer_needed', 'potentially_unused'})
            self.assertTrue(review['limitation'])
            self.assertTrue(review['next_action'])
            self.assertEqual(bool(signal['consumers']), review['category'] == 'declared_consumer')
            self.assertEqual(signal['delivery']['runtime_status'], 'NOT_RUN')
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
