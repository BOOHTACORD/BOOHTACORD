import unittest
from .stage_analysis import counter_rates, steady_window, stage_windows
class RateProofTests(unittest.TestCase):
 def test_separates_layers_and_marks_missing_minutes(self):
  rows = [
   {'event':'native_capture_sample','at_ms':30500,'accepted_frames':2},
   {'event':'native_capture_sample','at_ms':31500,'accepted_frames':62},
   {'event':'sender_stage_sample','at_ms':31000,'layers':[
    {'state':'ACTIVE','layer_index':0,'encoded_fps':60,'sent_fps':59},
    {'state':'ACTIVE','layer_index':1,'encoded_fps':18,'sent_fps':0},
    {'state':'PAUSED','layer_index':2,'encoded_fps':5}]},
  ]
  minutes = stage_windows(rows, 500, 30000, 330000)
  self.assertEqual(len(minutes), 5)
  self.assertEqual(minutes[0]['accepted_fps']['median'], 60)
  self.assertEqual(minutes[0]['layers']['1']['encoded_fps']['median'], 18)
  self.assertEqual(minutes[0]['layers']['1']['sent_fps']['median'], 0)
  self.assertNotIn('2', minutes[0]['layers'])
  self.assertIsNone(minutes[1]['accepted_fps'])
  self.assertEqual(minutes[1]['capture_max_gap_ms'], 60000)
  self.assertEqual(stage_windows(rows, None, 30000, 330000), [])

 def test_missing_reset_and_backward_clock_are_unknown(self):
  rows=[{'at_ms':0,'accepted_frames':10},{'at_ms':1000,'accepted_frames':40},{'at_ms':2000,'accepted_frames':None},{'at_ms':3000,'accepted_frames':1},{'at_ms':2500,'accepted_frames':20},{'at_ms':4000,'accepted_frames':10}]
  self.assertEqual(counter_rates(rows,'accepted_frames'),[30.0])

 def test_restart_and_missing_snapshots_do_not_manufacture_fps(self):
  def capture(at, generation, counter, status='active'):
   return dict(event='native_capture_sample', at_ms=at, status=status,
               generation=generation, accepted_frames=counter,
               postprocessed_frames=counter, source_class='window',
               engine='screen_capture_kit')
  rows = [
   capture(30000, 1, 0), capture(31000, 1, 30),
   capture(32000, 2, 100), capture(33000, 2, 100),
   capture(40000, 2, 140, 'stopped'),
   capture(55000, 2, 150, 'unavailable'),
   capture(65000, 2, 170, 'pending'),
   capture(75000, None, 180), capture(89000, 3, 250),
  ]
  minute, = stage_windows(rows, 0, 30000, 90000)
  self.assertEqual(counter_rates(rows, 'accepted_frames'), [30, 0])
  self.assertEqual(minute['postprocessed_fps']['count'], 2)
  self.assertEqual(minute['capture_snapshots'], 9)
  self.assertEqual(minute['capture_usable_snapshots'], 5)
  self.assertEqual(minute['capture_max_gap_ms'], 56000)
  self.assertEqual(minute['capture_generations'], [1, 2, 3])
  gap, = stage_windows(rows[4:8], 0, 30000, 90000)
  self.assertIsNone(gap['accepted_fps'])
  self.assertEqual(gap['capture_max_gap_ms'], 60000)

 def test_source_switch_and_capture_resize_are_new_baselines(self):
  rows = [dict(generation=1, status='active', at_ms=i*1000,
               accepted_frames=i*60, source_class=kind, source_width=width)
          for i,(kind,width) in enumerate([
           ('display', 1920), ('window', 1920), ('window', 1280), ('window', 1280)])]
  self.assertEqual(counter_rates(rows, 'accepted_frames'), [60])

 def test_summary_does_not_invent_a_rate_between_layers(self):
  import json, tempfile
  from pathlib import Path
  from unittest.mock import patch
  from . import stage_analysis
  active = dict(state='ACTIVE', layer_index=0, encoded_fps=60, sent_fps=59)
  layers = [active, dict(active, layer_index=1, encoded_fps=18, sent_fps=0)]
  events = [dict(event='publish_returned', at_ms=0),
            dict(event='sender_stage_sample', at_ms=31000, layers=layers)]
  with tempfile.TemporaryDirectory() as work, patch.object(stage_analysis, 'OUT', Path(work)):
   path = Path(work)
   (path/'receiver-1.json').write_text('{}')
   def summarize():
    native = dict(status='PASS', observed_native=dict(events=events))
    (path/'healthy-1.json').write_text(json.dumps(native))
    return stage_analysis.summarize(1)
   multi = summarize()
   self.assertIsNone(multi['encoded_fps'])
   self.assertIsNone(multi['sent_fps'])
   self.assertEqual(multi['native_stage_windows'][0]['layers']['1']['sent_fps']['median'], 0)
   layers.pop()
   single = summarize()
   self.assertEqual(single['encoded_fps']['median'], 60)
   self.assertEqual(single['sent_fps']['median'], 59)

 def test_extended_window_requires_matching_observed_viewer_duration(self):
  case={'status':'PASS','warmup_seconds':30,'steady_seconds':300}
  viewer={'status':'PASS','warmupSeconds':30,'steadySeconds':300,'measurement':{'sampleDurationMs':300001}}
  self.assertEqual(steady_window(case,viewer),(30000,330000))
  with self.assertRaises(ValueError):
   steady_window(case,{**viewer,'measurement':{'sampleDurationMs':299999}})
  with self.assertRaises(ValueError):
   steady_window({},viewer)
  with self.assertRaises(ValueError):
   steady_window(case,{**viewer,'status':'FAIL'})
  self.assertEqual(steady_window({},{}),(30000,90000))
