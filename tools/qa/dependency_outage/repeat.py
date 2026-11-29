"""Repeat the unchanged real fault profile; every committed delivery must pass."""
import json
import subprocess
import sys
from .observe import require

def run(root,rows):
 reports=[]
 for index in range(3):
  subprocess.run([sys.executable,'-m','tools.load.controller.run','--accounts','2','--seconds','40','--profile','faults'],cwd=root,check=True,stdout=subprocess.DEVNULL)
  value=json.loads((root/'.out/backend-load/faults/report.json').read_text());d=value['driver'];fanout=d['Routes']['fanout']
  require(value['outcome']=='PASS' and value['owned_resources_removed'] is True and not value['cleanup_failures'])
  require(d['Outcome']==d['Cleanup']=='PASS' and fanout['Count']>0 and fanout['Errors']==0 and fanout['P95MS']<500)
  require(d['Criteria']['message_ws_p95_500ms']=='PASS')
  reports.append(value);rows.append(dict(case='fanout-fault-repeat-'+str(index),deliveries=fanout['Count'],errors=0,p95_ms=fanout['P95MS'],cleanup=True))
 return reports
