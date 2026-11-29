"""Default actual300s upload budgets; sources are private-fixture logical peers."""
from concurrent.futures import ThreadPoolExecutor
import time
from .observe import clean,error,record,require,resources


def attempt(data,index,source):
 return data.client(index).request('POST',data.upload(index),b'',direct=True,source=source)

def run(stack,data,rows):
 stack.restart()
 for _ in range(10):require(attempt(data,0,'192.0.2.1')['status']==400)
 response=attempt(data,0,'192.0.2.1');error(response,429,'RATE_LIMITED',True)
 require(attempt(data,1,'192.0.2.1')['status']==400)
 record(rows,'account-rate',admitted=10,rejected=1,peer_status=400,retry=int(response['headers']['Retry-After']))
 stack.restart()
 for i in range(200):require(attempt(data,i,'192.0.2.2')['status']==400)
 response=attempt(data,200,'192.0.2.2');error(response,429,'RATE_LIMITED',True)
 require(attempt(data,201,'192.0.2.3')['status']==400)
 record(rows,'source-rate',admitted=200,rejected=1,peer_status=400,retry=int(response['headers']['Retry-After']))
 # All TLS clients share the source observed by the full production proxy.
 stack.restart()
 for i in range(200):
  response=data.client(i).request('POST',data.upload(i),b'')
  require(response['status']==400)
 response=data.client(201).request('POST',data.upload(201),b'')
 error(response,429,'RATE_LIMITED',True)
 record(rows,'proxy-source-rate',admitted=200,rejected=1)
 stack.restart();started=time.monotonic()
 def request(index):return attempt(data,index%500,'192.0.2.'+str(index//200+1))
 with ThreadPoolExecutor(max_workers=16) as workers:
  responses=list(workers.map(request,range(5000)))
 require(all(r['status']==400 and not r['cookie'] for r in responses))
 response=attempt(data,500,'198.18.0.1');error(response,429,'RATE_LIMITED',True)
 first_retry=int(response['headers']['Retry-After'])
 record(rows,'global-rate',admitted=5000,rejected=1,retry=first_retry,resources=resources(stack))
 time.sleep(2)
 response=attempt(data,501,'198.18.0.2');error(response,429,'RATE_LIMITED',True)
 retry=int(response['headers']['Retry-After']);require(retry<first_retry)
 record(rows,'global-rate-retained',status=429,retry=retry,first_retry=first_retry)
 # No restart, clock mutation or table reset from saturation through recovery.
 time.sleep(retry+1)
 require(time.monotonic()-started>=300)
 require(attempt(data,0,'192.0.2.1')['status']==400)
 require(attempt(data,502,'198.18.0.3')['status']==400)
 record(rows,'rate-window-recovered',seconds=round(time.monotonic()-started,3),same_actor_source=400,fresh_actor_source=400)
 clean(stack);record(rows,'rate-baseline',inflight=0,reserved=0,staging=0)
