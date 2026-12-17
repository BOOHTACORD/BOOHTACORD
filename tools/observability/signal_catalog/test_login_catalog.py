"""Login outcome/stage consumers preserve source-only delivery status."""
import unittest

from .build import build


class LoginOutcomeCatalogTest(unittest.TestCase):
    def test_login_events_and_service_span_have_explicit_consumers(self):
        expected = {'app.auth.signed_in': 81, 'auth.login.server': 82}
        rows = [row for row in build()['signals'] if row['source_name'] in expected]
        self.assertEqual(len(rows), len(expected))
        for row in rows:
            name = row['source_name']
            with self.subTest(name=name):
                self.assertEqual(row['scenario'], 'auth')
                self.assertEqual(row['delivery']['runtime_status'], 'NOT_RUN')
                self.assertEqual(row['consumer_review']['category'], 'declared_consumer')
                self.assertIn(expected[name], [c.get('panel') for c in row['consumers']
                                               if c.get('dashboard_uid') == 'boohtacord-traces'])
