"""Actual DB pause and post-auth locks; no late commits and idempotent recovery."""
from concurrent.futures import ThreadPoolExecutor
import time
import uuid
from tools.qa.ws_session.client import Client
from tools.qa.ws_session.measure import healthy,drain,active,until,require
from .observe import error,timed,resources

def run(stack,driver,channels,pair,rows):
 client=Client(stack.cookies[0][0])
 for cycle in range(3):
  ids=healthy(driver,[stack.cookies[0][0]])
  with stack.pause('db'):
   elapsed=timed(lambda:client.request('GET','/api/v1/me'),'SESSION_UNAVAILABLE')
   until(lambda:driver.ask('snapshot',ids=ids)[0]['closed'],seconds=5)
   state=driver.ask('snapshot',ids=ids)[0];require(state['close_code']==1013)
   r=driver.ask('dial',cookies=[client.cookie])[0]
   require(r['status']==503 and r['code']=='REALTIME_UNAVAILABLE' and not r['cookie'])
   if cycle==0:
    with ThreadPoolExecutor(max_workers=6) as worker:responses=list(worker.map(lambda _:client.request('GET','/api/v1/me'),range(6)))
    for r in responses:error(r,'SESSION_UNAVAILABLE')
    rows.append(dict(case='database-concurrent',denied=6,cookie=False))
  require(client.request('GET','/api/v1/me')['status']==200)
  drain(driver);healthy(driver,[client.cookie]);require(active()==1);drain(driver)
  rows.append(dict(case='database-cycle-'+str(cycle),status=503,seconds=elapsed,close_code=1013,recovered=200,resources=resources(stack)))
 # Terminate only connections in this owned fixture DB; current SQL connection survives.
 stack.sql("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='qa' AND backend_type='client backend' AND pid<>pg_backend_pid()")
 statuses=[]
 reset_started=time.monotonic()
 for _ in range(8):
  r=client.request('GET','/api/v1/me');require(r['status'] in (200,503) and not r['headers'].get('Set-Cookie'));statuses.append(r['status'])
  if r['status']==200:break
  error(r,'SESSION_UNAVAILABLE');time.sleep(1)
 require(statuses[-1]==200 and time.monotonic()-reset_started<10)
 rows.append(dict(case='database-connections-reset',recovered=200,cookie=False,attempts=len(statuses)))
 for kind,table,target in [('text','messages','/api/v1/channels/'+channels['TEXT']),('dm','direct_message_messages','/api/v1/direct-messages/'+pair)]:
  ident=str(uuid.uuid4());body=dict(client_message_id=ident,body='synthetic dependency fixture')
  before=int(stack.sql('SELECT count(*) FROM '+table))
  with stack.locked(table):elapsed=timed(lambda:client.request('POST',target+'/messages',body),'MESSAGE_UNAVAILABLE')
  require(int(stack.sql('SELECT count(*) FROM '+table))==before)
  first=client.request('POST',target+'/messages',body);second=client.request('POST',target+'/messages',body)
  require(first['status']==second['status']==201 and first['body']['id']==second['body']['id'])
  require(int(stack.sql('SELECT count(*) FROM '+table))==before+1)
  rows.append(dict(case=kind+'-locked-write',status=503,seconds=elapsed,late_commits=0,retry=201,duplicates=0))
 rows.append(dict(case='database-baseline',active=active(),resources=resources(stack)))
