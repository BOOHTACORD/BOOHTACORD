"""Content-free stage distributions, with separate native and viewer windows."""
import argparse,hashlib,json,math,statistics
from .run import OUT

def number(v):return type(v)in(int,float)and math.isfinite(v)and v>=0

def usable_capture(row, key):
    if not number(row.get(key)) or not number(row.get('at_ms')):
        return False
    # Historical counter-only snapshots predate the versioned bridge.
    if not any(k in row for k in ('schema_version', 'status', 'generation')):
        return True
    generation = row.get('generation')
    return (row.get('schema_version', 1) == 1 and row.get('status') == 'active'
            and type(generation) is int and generation >= 0)


def counter_rates(rows,key):
 out=[]
 identity = ('generation', 'engine', 'source_class', 'source_width', 'source_height',
             'configured_width', 'configured_height', 'configured_max_fps')
 for a,b in zip(rows,rows[1:]):
  if not usable_capture(a, key) or not usable_capture(b, key):continue
  if any(a.get(k) != b.get(k) for k in identity):continue
  av,bv=a.get(key),b.get(key);start,end=a.get('at_ms'),b.get('at_ms')
  if end<=start or bv<av:continue
  out.append((bv-av)*1000/(end-start))
 return out

def distribution(values):
 values=[v for v in values if number(v)]
 return None if not values else {'count':len(values),'min':min(values),'median':statistics.median(values),'max':max(values)}

def steady_window(case, viewer):
 if 'steady_seconds' not in case and viewer.get('steadySeconds') in (None, 60):
  return 30_000, 90_000
 measured = viewer.get('measurement', {}).get('sampleDurationMs')
 if (case.get('status') != 'PASS' or case.get('warmup_seconds') != 30 or
     case.get('steady_seconds') != 300 or viewer.get('steadySeconds') != 300 or
     viewer.get('status') != 'PASS' or viewer.get('warmupSeconds') != 30 or
     not number(measured) or measured < 300_000):
  raise ValueError('Matching complete five-minute stage receipts required')
 return 30_000, 330_000

def stage_windows(rows, publish, start_ms, end_ms):
    """Separate simulcast layers and show uncovered time on the native clock."""
    if not number(publish):
        return []
    windows = []
    for offset in range(start_ms, end_ms, 60_000):
        left = publish + offset
        right = publish + min(offset + 60_000, end_ms)
        samples = [r for r in rows if number(r.get('at_ms')) and left <= r['at_ms'] < right]
        capture = [r for r in samples if r.get('event') == 'native_capture_sample']
        usable = [r for r in capture if usable_capture(r, 'accepted_frames')]
        times = [left, *sorted(r['at_ms'] for r in usable), right]
        groups = {}
        for sample in samples:
            if sample.get('event') != 'sender_stage_sample':
                continue
            for layer in sample.get('layers', []):
                index = layer.get('layer_index')
                if layer.get('state') == 'ACTIVE' and type(index) is int and index >= 0:
                    groups.setdefault(str(index), []).append(layer)
        windows.append({
            'start_after_publish_ms': offset,
            'duration_ms': right - left,
            'capture_snapshots': len(capture),
            'capture_usable_snapshots': len(usable),
            'capture_generations': sorted({r['generation'] for r in usable if 'generation' in r}),
            'capture_max_gap_ms': max(b - a for a, b in zip(times, times[1:])),
            'accepted_fps': distribution(counter_rates(capture, 'accepted_frames')),
            'postprocessed_fps': distribution(counter_rates(capture, 'postprocessed_frames')),
            'layers': {
                key: {metric: distribution([row.get(metric) for row in group])
                      for metric in ('encoded_fps', 'sent_fps', 'encode_ms_per_frame')}
                for key, group in groups.items()
            },
        })
    return windows


def summarize(index):
 native=json.loads((OUT/f'healthy-{index}.json').read_text());viewer=json.loads((OUT/f'receiver-{index}.json').read_text());events=native.get('observed_native',{}).get('events',[])
 case_path=OUT/f'stage-case-{index}.json'
 case=json.loads(case_path.read_text()) if case_path.is_file() else {}
 start_ms,end_ms=steady_window(case,viewer)
 if end_ms == 330_000 and (case.get('index') != index or viewer.get('case') != index or
                           native.get('status') != 'PASS'):
  raise ValueError('Mismatched or incomplete five-minute flow')
 publish=next((r['at_ms']for r in events if r.get('event')=='publish_returned'),None)
 rows=[]if not number(publish) else[r for r in events if number(r.get('at_ms'))and publish+start_ms<=r['at_ms']<=publish+end_ms]
 capture=[r for r in rows if r.get('event')=='native_capture_sample']
 samples = [[layer for layer in row.get('layers', []) if layer.get('state') == 'ACTIVE']
            for row in rows if row.get('event') == 'sender_stage_sample']
 layers = [layer for sample in samples for layer in sample]
 indices = {layer.get('layer_index') for layer in layers}
 ambiguous = any(len(sample) > 1 for sample in samples) or len(indices) > 1
 comparable = [] if ambiguous else layers
 result={'status':'PARTIAL','flow_status':native.get('status'),'index':index,'scope':'Co-hosted diagnostic prototype, not hardware or physical presentation SLO','native_window':'publish-return own monotonic +30..90 seconds, separate viewer clock; no cross-clock subtraction','capture_snapshot_count':len(capture),'accepted_capture_fps':distribution(counter_rates(capture,'accepted_frames')),'postprocessed_fps':distribution(counter_rates(capture,'postprocessed_frames')),'capture_last':capture[-1]if capture else None,'processing_p95_ms_rolling_snapshot_distribution':distribution([r.get('processing_p95_ms')for r in capture]),'encoded_fps':distribution([r.get('encoded_fps')for r in comparable]),'sent_fps':distribution([r.get('sent_fps')for r in comparable]),'encode_ms_per_frame':distribution([r.get('encode_ms_per_frame')for r in comparable]),'average_qp_codec_dependent':distribution([r.get('average_qp_codec_dependent')for r in comparable]),'encoder_implementation_reported_not_hardware':sorted(set(r['encoder_implementation_reported']for r in layers if isinstance(r.get('encoder_implementation_reported'),str))),'reported_power_efficient_not_hardware':list(set(r['power_efficient_encoder_reported_not_hardware']for r in layers if isinstance(r.get('power_efficient_encoder_reported_not_hardware'),bool))),'selected_publisher_transport':next((r['publisher_selected_transport']for r in layers if r.get('publisher_selected_transport')is not None),None),'fresh_encoder_parameters':[r for r in events if r.get('event')=='fresh_encoder_parameters'],'descriptor_final_state':next((r for r in reversed(rows)if r.get('event')=='descriptor_state'),None),'metadata_HTTP_statuses':[r for r in events if r.get('event')=='descriptor_http_response'],'receiver_decoded_p05_fps':viewer.get('measurement',{}).get('decodedP05Fps'),'receiver_presentation':viewer.get('measurement',{}).get('presentation'),'receiver_sequence':viewer.get('measurement',{}).get('sequence'),'receiver_first_frame_evidence':viewer.get('firstFrameEvidence'),'receipts_sha256':{name:hashlib.sha256((OUT/name).read_bytes()).hexdigest()for name in (f'healthy-{index}.json',f'receiver-{index}.json')}}
 result['multiple_active_layers'] = ambiguous
 result['receiver_stage_windows']=viewer.get('measurement',{}).get('viewerWindows')
 result['native_stage_windows']=stage_windows(rows,publish,start_ms,end_ms)
 result['native_window']=f'publish-return own monotonic +{start_ms//1000}..{end_ms//1000} seconds; separate viewer clock'
 return result

def main():
 p=argparse.ArgumentParser();p.add_argument('--indices',type=int,nargs='+',required=True);args=p.parse_args()
 for i in args.indices:
  if i not in range(1,21):raise ValueError('Bounded existing run index required')
  result=summarize(i);(OUT/f'stage-summary-{i}.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({k:result[k]for k in ['index','flow_status','capture_snapshot_count','accepted_capture_fps','encoded_fps','sent_fps','receiver_decoded_p05_fps']}))
if __name__=='__main__':main()
