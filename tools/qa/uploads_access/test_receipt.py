"""Receipt rejects omitted evidence, permissive revoke, fake clocks and leaks."""
import copy
import json
from pathlib import Path
import unittest
from .receipt import validate


def fixture():
 return json.loads(Path(__file__).with_name('receipt-fixture.json').read_text())


class ReceiptTests(unittest.TestCase):
 def test_complete_matrix(self):self.assertEqual(validate(fixture()),fixture())
 def test_missing_reordered_duplicate(self):
  rows=fixture()
  for value in ([],rows[:-1],rows+[rows[0]],list(reversed(rows))):
   with self.assertRaises(AssertionError):validate(value)
 def test_unsafe_results_fail(self):
  for case,key,value in [('dm-commit-logout','status',201),('text-commit-revoked','new_metadata',1),
      ('dm-private-pair','peer_status',404),('maximum-timeout','seconds',60),
      ('maximum-timeout','progress_ticks',0),('maximum-timeout','max_progress_gap',61),
      ('idle-timeout','cookie',True),('rate-window-recovered','seconds',1),
      ('body-baseline','staging',1),('text-download-preview','safe_headers',False),
      ('global-slots','reserved',0),('capacity-denied','status',201)]:
   with self.subTest(case=case,key=key):
    rows=copy.deepcopy(fixture());next(r for r in rows if r['case']==case)[key]=value
    with self.assertRaises(AssertionError):validate(rows)
