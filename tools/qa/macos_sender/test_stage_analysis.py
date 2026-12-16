import unittest
from .stage_analysis import counter_rates, steady_window
class RateProofTests(unittest.TestCase):
 def test_missing_reset_and_backward_clock_are_unknown(self):
  rows=[{'at_ms':0,'accepted_frames':10},{'at_ms':1000,'accepted_frames':40},{'at_ms':2000,'accepted_frames':None},{'at_ms':3000,'accepted_frames':1},{'at_ms':2500,'accepted_frames':20},{'at_ms':4000,'accepted_frames':10}]
  self.assertEqual(counter_rates(rows,'accepted_frames'),[30.0])

 def test_extended_window_requires_matching_observed_viewer_duration(self):
  case={'status':'PASS','warmup_seconds':30,'steady_seconds':300}
  viewer={'steadySeconds':300,'measurement':{'sampleDurationMs':300001}}
  self.assertEqual(steady_window(case,viewer),(30000,330000))
  with self.assertRaises(ValueError):
   steady_window(case,{**viewer,'measurement':{'sampleDurationMs':299999}})
  self.assertEqual(steady_window({},{}),(30000,90000))
