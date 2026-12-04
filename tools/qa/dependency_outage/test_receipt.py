import copy,json,unittest
from pathlib import Path
from .receipt import validate

def fixture():return json.loads(Path(__file__).with_name('receipt-fixture.json').read_text())
class ReceiptTests(unittest.TestCase):
 def test_signal_recovery_requires_bounded_finite_measurements(self):
  for name in ('media-connected','redis-pause','sfu-pause'):
   for key,values in [('attempts',[None,0,5,True]),('recovery_seconds',[None,-1,25,float('nan'),True])]:
    for value in values:
     with self.subTest(case=name,key=key,value=value):
      rows=fixture();row=next(r for r in rows if r['case']==name);row[key]=value
      with self.assertRaises(AssertionError):validate(rows)
 def test_full_matrix(self):self.assertEqual(validate(fixture()),fixture())
 def test_missing_duplicate_reordered(self):
  rows=fixture()
  for value in ([],rows[:-1],rows+[rows[0]],list(reversed(rows))):
   with self.assertRaises(AssertionError):validate(value)
 def test_unsafe_bound_recovery_and_false_empty(self):
  for name,key,value in [('database-cycle-0','seconds',10),('database-cycle-1','status',500),('text-locked-write','late_commits',1),('dm-locked-write','duplicates',1),('redis-pause','false_empty',1),('sfu-pause','recovered',503),('fanout-fault-repeat-0','errors',1),('fanout-fault-repeat-1','cleanup',False),('metrics-privacy','series',0),('api-process-restart','preserved',False)]:
   with self.subTest(case=name,key=key):
    rows=copy.deepcopy(fixture());next(r for r in rows if r['case']==name)[key]=value
    with self.assertRaises(AssertionError):validate(rows)
