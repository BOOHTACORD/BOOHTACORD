"""Repeat the unchanged real fault profile; every committed delivery must pass."""
import copy
import hashlib
import json
import subprocess
import sys
from .observe import require
from tools.ci.artifact_policy.capture_data import safe_json

def public_report(value,digest):
 public=copy.deepcopy(value);public['raw_report_sha256']=digest
 # Route names are values, never sensitive object keys; retain every statistic.
 public['driver']['Routes']=[dict(route=name,statistics=stats) for name,stats in public['driver']['Routes'].items()]
 safe_json(public);return public

def run(root,rows):
 reports=[]
 for index in range(3):
  subprocess.run([sys.executable,'-m','tools.load.controller.run','--accounts','2','--seconds','40','--profile','faults'],cwd=root,check=True,stdout=subprocess.DEVNULL)
  raw=(root/'.out/backend-load/faults/report.json').read_bytes();value=json.loads(raw);d=value['driver'];fanout=d['Routes']['fanout']
  require(value['outcome']=='PASS' and value['owned_resources_removed'] is True and not value['cleanup_failures'])
  require(d['Outcome']==d['Cleanup']=='PASS' and fanout['Count']>0 and fanout['Errors']==0 and fanout['P95MS']<500)
  require(d['Criteria']['message_ws_p95_500ms']=='PASS')
  reports.append(public_report(value,hashlib.sha256(raw).hexdigest()));rows.append(dict(case='fanout-fault-repeat-'+str(index),deliveries=fanout['Count'],errors=0,p95_ms=fanout['P95MS'],cleanup=True))
 return reports
