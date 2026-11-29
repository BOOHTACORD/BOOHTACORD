import copy,unittest
from tools.ci.artifact_policy.capture_data import safe_json
from . import repeat

class PublicationTests(unittest.TestCase):
 def fixture(self):
  return dict(outcome='PASS',driver=dict(Routes=dict(session=dict(Count=3,Errors=0),fanout=dict(Count=2,Errors=0)),Criteria=dict(message_ws_p95_500ms='PASS')))
 def test_session_statistics_are_public_without_losing_values(self):
  original=self.fixture();before=copy.deepcopy(original)
  public=repeat.public_report(original,'a'*64)
  safe_json(public)
  routes={row['route']:row['statistics'] for row in public['driver']['Routes']}
  self.assertEqual(routes,original['driver']['Routes'])
  self.assertEqual(public['driver']['Criteria'],original['driver']['Criteria'])
  self.assertEqual(public['raw_report_sha256'],'a'*64)
  self.assertEqual(original,before)
 def test_actual_secret_still_fails(self):
  value=self.fixture();value['driver']['token']='synthetic-secret'
  with self.assertRaises(ValueError):repeat.public_report(value,'a'*64)
