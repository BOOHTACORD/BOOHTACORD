import unittest
from .privacy import validate
class PrivacyTests(unittest.TestCase):
 def test_finite_route_and_public_build_labels(self):
  self.assertEqual(validate('x{route="/api/v1/channels/{channelID}/messages",status="201",method="POST"} 1\ny{goversion="go1.26.4"} 1'),2)
 def test_private_identifiers_fail(self):
  for raw in ['x{login="synthetic"} 1','x{source="192.0.2.10"} 1','x{owner="a1b4cc4a-2f12-4c7e-8f18-9d6dba5c6610"} 1','x{cookie="secret"} 1','x{route="/api/v1/u/12345678901234567890"} 1']:
   with self.assertRaises(AssertionError):validate(raw)
