"""Bounded production HTTP/Postgres/Caddy uploads/access acceptance; no live service."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import signal
import subprocess
import tempfile
import time
from tools.qa.local_features.source_identity import source_identity
from tools.ci.actual_acceptance.session import cleanup
from .fixture import Stack
from .seed import Data
from .observe import clean,finite,record,state
from .receipt import POLICY,validate
from . import access,boundaries,concurrency,rates,revocation,timers


def sources(root):
 paths=['backend/Dockerfile','backend/go.mod','backend/go.sum','deploy/caddy/Caddyfile','contracts/openapi.yaml',
        'tools/qa/client_lifecycle/stack.py','tools/qa/client_lifecycle/services.py',
        'tools/qa/local_features/source_identity.py','tools/ci/actual_acceptance/session.py']
 for directory in ('storage','app/storage_routes','app/runtime','config/runtime',
                   'identity/authenticate_session','identity/session','identity/logout_user',
                   'chat/create_text_message','chat/send_direct_message','chat/list_direct_message_history',
                   'chat/search_direct_message_history','chat/delete_text_message','chat/delete_direct_message'):
  paths += [p.relative_to(root).as_posix() for p in (root/'backend/internal'/directory).rglob('*.go')
            if not p.name.endswith('_test.go')]
 paths += [p.relative_to(root).as_posix() for p in (root/'tools/qa/uploads_access').iterdir()
           if p.suffix in ('.py','.json')]
 return {p:hashlib.sha256((root/p).read_bytes()).hexdigest() for p in sorted(set(paths))}


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--output',default='.out/uploads-access')
 args=parser.parse_args();root=Path(__file__).resolve().parents[3];destination=(root/args.output).resolve()
 if not destination.is_relative_to((root/'.out').resolve()):raise ValueError('Report must stay in ignored output')
 destination.mkdir(parents=True,exist_ok=False)
 before,bound,started=source_identity(root),sources(root),time.monotonic()
 report=dict(schema_version=1,status='FAIL',mocks=False,synthetic_accounts=True,cases=[],policy=POLICY,
  source_revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),
  source_identity=before,source_files=bound,owned_resources_removed=False,
  physical_acceptance='NOT_RUN',media_capacity_claim=False)
 def interrupt(*_):raise KeyboardInterrupt('Owned fixture interrupted')
 previous=signal.signal(signal.SIGTERM,interrupt)
 with tempfile.TemporaryDirectory(prefix='qa-uploads-',dir=root/'.out') as temporary:
  work=Path(temporary);instances=[];owner=None
  try:
   main_work=work/'main';main_work.mkdir();stack=Stack(root,main_work);owner=stack.owner;instances.append(stack)
   timer_work=work/'timer';timer_work.mkdir();timer=Stack(root,timer_work,ports=(4930,4940),owner=owner);instances.append(timer)
   stack.start();data=Data(stack);timer.start();timer_data=Data(timer,16)
   with ThreadPoolExecutor(max_workers=1) as worker:
    pending=worker.submit(timers.run,timer,timer_data)
    for module in (concurrency,rates,boundaries,revocation,access):
     report['stage']=module.__name__.rsplit('.',1)[-1];module.run(stack,data,report['cases'])
     print('stage=uploads-'+report['stage']+'-complete',flush=True)
    clean(stack);series=finite(stack);baseline=state(stack);stack.close()
    capacity_work=work/'capacity';capacity_work.mkdir()
    limited=Stack(root,capacity_work,owner=owner,capacity=2147483648+51000000);instances.append(limited)
    limited.start();concurrency.capacity(limited,Data(limited,16),report['cases']);limited.close()
    report['stage']='timers';report['cases']+=pending.result(timeout=960)
   record(report['cases'],'final-baseline',**baseline,staging=0,metric_series=series)
   validate(report['cases']);report.update(status='PASS',stage='complete')
  except BaseException as error:
   report['failure_type']=type(error).__name__
  finally:
   removed=True
   for instance in reversed(instances):
    try:instance.close()
    except BaseException:removed=False
   if owner:
    try:cleanup(owner)
    except BaseException:removed=False
   report['owned_resources_removed']=removed
   if not removed:report.update(status='FAIL',failure_type='OwnedCleanupFailed')
 signal.signal(signal.SIGTERM,previous)
 report['source_stability']='PASS' if before==source_identity(root) and bound==sources(root) else 'FAIL'
 if report['source_stability']!='PASS':report['status']='FAIL'
 report['elapsed_seconds']=round(time.monotonic()-started,3)
 (destination/'report.json').write_text(json.dumps(report,sort_keys=True,indent=2)+'\n')
 print('Uploads/access '+report['status'],flush=True)
 if report['status']!='PASS':raise SystemExit(1)


if __name__=='__main__':main()
