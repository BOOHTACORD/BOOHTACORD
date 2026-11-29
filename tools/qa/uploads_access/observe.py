"""Finite metrics and exact owned-file observations; bounded cleanup polling."""
import re
import subprocess
import time
import urllib.request


def require(value):
 if not value:raise AssertionError('Upload/access acceptance differs')

def until(predicate,seconds=10):
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  if predicate():return
  time.sleep(.05)
 raise AssertionError('Bounded upload observation did not arrive')

def metrics(stack):
 with urllib.request.urlopen('http://127.0.0.1:'+str(stack.ports[1])+'/metrics',timeout=8) as response:raw=response.read(2_000_001)
 require(len(raw)<=2_000_000)
 return {line.split()[0]:float(line.split()[1]) for line in raw.decode().splitlines() if line and not line.startswith('#')}

def state(stack):
 values=metrics(stack)
 return dict(inflight=int(values['voice_platform_uploads_inflight']),
             reserved=int(values['voice_platform_attachment_upload_reserved_bytes']))

def reserved(stack,count):until(lambda:state(stack)==dict(inflight=count,reserved=count*25_000_000))

def files(stack):
 value=subprocess.check_output(['docker','exec',stack.owned('keeper'),'sh','-c',
                                'find /attachments/staging -type f | wc -l; find /attachments/unattached -type f | wc -l'],text=True)
 staging,stored=map(int,value.split());return dict(staging=staging,stored=stored)

def clean(stack):
 reserved(stack,0);until(lambda:files(stack)['staging']==0)

def resources(stack):
 values=metrics(stack)
 result=dict(rss_bytes=int(values['process_resident_memory_bytes']),fds=int(values['process_open_fds']),
             goroutines=int(values['go_goroutines']),db_connections=int(stack.sql("SELECT count(*) FROM pg_stat_activity WHERE datname='qa'")))
 require(result['rss_bytes']<700*1024*1024 and result['fds']<1024 and result['goroutines']<3000 and result['db_connections']<64)
 return result

def error(response,status,code=None,retry=False):
 require(response['status']==status and not response['cookie'])
 require('no-store' in response['headers']['Cache-Control'])
 if code:require(response['code']==code)
 if retry:require(int(response['headers']['Retry-After'])>=1)

def record(rows,name,**values):rows.append(dict(case=name,**values))

def finite(stack):
 values=metrics(stack)
 # These upload/storage gauges and failures never carry a user/session/source label.
 selected=[key for key in values if key.startswith(('voice_platform_upload','voice_platform_attachment_'))]
 for key in selected:
  for name,value in re.findall(r'(\w+)="([^"]*)"',key):
   if name=='reason':require(value in {'internal','timeout','too_large','invalid_multipart','insufficient_storage','target_unavailable'})
   elif name=='le':require(value=='+Inf' or bool(re.fullmatch(r'[0-9.eE+-]+',value)))
   else:require(False)
 return len(selected)
