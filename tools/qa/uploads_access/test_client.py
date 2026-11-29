"""Security fixture clients cannot become arbitrary network clients."""
import unittest
from .client import Client

class ClientBoundaryTests(unittest.TestCase):
 def test_only_the_two_isolated_port_pairs_are_accepted(self):
  for ports in [(4910,4920),(4930,4940)]:
   self.assertEqual(Client(ports=ports).ports,ports)
  for ports in [(443,80),(4810,4820),(4910,4940),(0,0),('4910','4920')]:
   with self.subTest(ports=ports),self.assertRaises(ValueError):Client(ports=ports)
 def test_absolute_or_non_api_target_fails_before_network(self):
  client=Client()
  for path in ['https://example.com/api/v1/','//example.com/api/v1/','/private','/metrics']:
   with self.subTest(path=path),self.assertRaises(ValueError):client.request('GET',path)
 def test_origin_is_not_caller_controlled(self):
  client=Client(ports=(4930,4940))
  self.assertEqual(client.origin,'https://localhost:4930')
