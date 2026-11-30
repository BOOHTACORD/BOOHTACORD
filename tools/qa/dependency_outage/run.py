"""Actual isolated dependency failures, bounded recovery and repeated native fanout."""
import argparse,hashlib,json,signal,subprocess,tempfile,time,uuid
from pathlib import Path
from tools.qa.local_features.source_identity import source_identity
from tools.qa.ws_session.run import sources as ws_sources
from tools.qa.ws_session.client import Driver,Client
from tools.qa.ws_session.measure import active,require
from tools.ci.actual_acceptance.session import cleanup
from tools.load.controller.artifact_identity import api_binary_sha256
from .fixture import Stack
from .observe import prepare,resources
from .receipt import validate
from . import database,media,privacy,repeat
from .failure import location

def sources(root):
 value=ws_sources(root)
 paths=['deploy/livekit/compose.yaml','deploy/livekit/livekit.yaml','tools/qa/critical_client_acceptance/stack.py']
 for folder in ('tools/qa/dependency_outage','tools/load/controller','tools/load/guard','tools/load/provision','backend/internal/load','backend/internal/chat/message_operation','backend/internal/chat/create_text_message','backend/internal/chat/send_direct_message'):
  paths += [p.relative_to(root).as_posix() for p in (root/folder).rglob('*') if p.suffix in ('.go','.py','.json') and '__pycache__' not in p.parts]
 for name in paths:value[name]=hashlib.sha256((root/name).read_bytes()).hexdigest()
 return dict(sorted(value.items()))

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--output',default='.out/dependency-outage');args=parser.parse_args()
 root=Path(__file__).resolve().parents[3];destination=(root/args.output).resolve()
 require(destination.is_relative_to((root/'.out').resolve()));destination.mkdir(parents=True,exist_ok=False)
 before,bound,started=source_identity(root),sources(root),time.monotonic()
 report=dict(schema_version=1,status='FAIL',source_revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),source_identity=before,source_files=bound,mocks=False,synthetic_accounts=True,cases=[],owned_resources_removed=False,physical_acceptance='NOT_RUN',media_capacity_claim=False)
 def interrupt(*_):raise KeyboardInterrupt('Owned fixture interrupted')
 previous=signal.signal(signal.SIGTERM,interrupt)
 with tempfile.TemporaryDirectory(prefix='qa-outage-',dir=root/'.out') as tmp:
  stack=Stack(root,Path(tmp));driver=None;clean=True
  try:
   stack.start();print('stage=outage-fixture-ready',flush=True);driver=Driver(root,Path(tmp));channels,pair=prepare(stack)
   report['api_sha256']=api_binary_sha256(stack,Path(tmp))
   report['stage']='database';database.run(stack,driver,channels,pair,report['cases']);print('stage=outage-database-passed',flush=True)
   report['stage']='media';media.run(root,stack,driver,channels,report['cases']);print('stage=outage-media-passed',flush=True)
   client=Client(stack.cookies[0][0]);ident=str(uuid.uuid4());path='/api/v1/channels/'+channels['TEXT']+'/messages';body=dict(client_message_id=ident,body='synthetic recovery')
   first=client.request('POST',path,body);require(first['status']==201)
   driver.close();driver=None;stack.stop_api();stack.start_api()
   require(client.request('GET','/api/v1/me')['status']==200)
   second=client.request('POST',path,body);require(second['status']==201 and second['body']['id']==first['body']['id'])
   report['cases'].append(dict(case='api-process-restart',authenticated=200,replayed=201,preserved=True))
   report['cases'].append(dict(case='metrics-privacy',series=privacy.run(stack)))
   require(active()==0)
   stack.close();cleanup(stack.owner)
   report['stage']='fanout';report['loads']=repeat.run(root,report['cases']);print('stage=outage-fanout-passed',flush=True)
   report['cases'].append(dict(case='final-baseline',active=0))
   validate(report['cases']);report.update(status='PASS',stage='complete')
  except BaseException as e:
   report['failure_type']=type(e).__name__
   report['failure_frame']=location(e,root)
  finally:
   for close in ([driver.close] if driver else [])+[stack.close,lambda:cleanup(stack.owner)]:
    try:close()
    except BaseException:clean=False
   report['owned_resources_removed']=clean
   if not clean:report.update(status='FAIL',failure_type='OwnedCleanupFailed')
 signal.signal(signal.SIGTERM,previous)
 report['source_stability']='PASS' if before==source_identity(root) and bound==sources(root) else 'FAIL'
 if report['source_stability']!='PASS':report['status']='FAIL'
 report['elapsed_seconds']=round(time.monotonic()-started,3)
 (destination/'report.json').write_text(json.dumps(report,indent=2,sort_keys=True)+'\n')
 print('Dependency outage '+report['status'],flush=True)
 if report['status']!='PASS':raise SystemExit(1)
if __name__=='__main__':main()
