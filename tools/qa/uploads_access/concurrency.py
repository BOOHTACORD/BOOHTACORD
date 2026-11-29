"""Actual mixed text/DM bodies share default2/account and16/global slots."""
from .stream import Stream
from .observe import clean,error,files,record,require,reserved,resources


def run(stack,data,rows):
 stack.restart();streams=[];client=data.client(0)
 try:
  for kind in ['text','dm']:
   stream=Stream(client,data.upload(0,kind));stream.progress();streams.append(stream)
  reserved(stack,2)
  for kind in ['text','dm']:
   response=Stream(client,data.upload(0,kind)).complete()
   error(response,429,'UPLOAD_CONCURRENCY_LIMITED',True)
  record(rows,'account-slots',inflight=2,rejected=2,reserved=50_000_000)
  streams.pop().abort();reserved(stack,1)
  response=Stream(data.client(0,1),data.upload()).complete();require(response['status']==201)
  record(rows,'account-release-retry',status=201,inflight=1)
 finally:
  for stream in streams:stream.abort()
 clean(stack);stack.restart();streams=[]
 try:
  for i in range(16):
   stream=Stream(data.client(i),data.upload(i,'text' if i%2==0 else 'dm'));stream.progress();streams.append(stream)
  reserved(stack,16)
  response=Stream(data.client(16),data.upload(16)).complete()
  error(response,429,'UPLOAD_CONCURRENCY_LIMITED',True)
  record(rows,'global-slots',inflight=16,rejected=1,reserved=400_000_000,resources=resources(stack))
  streams.pop().abort();reserved(stack,15)
  require(Stream(data.client(16),data.upload(16)).complete()['status']==201)
  record(rows,'global-release-retry',status=201,inflight=15)
 finally:
  for stream in streams:stream.abort()
 clean(stack)
 require(files(stack)['stored']==data.metadata())
 record(rows,'concurrency-baseline',inflight=0,reserved=0,staging=0)


def capacity(stack,data,rows):
 streams=[];before=data.metadata()
 try:
  client=data.client(0)
  for _ in range(2):
   stream=Stream(client,data.upload());stream.progress();streams.append(stream)
  reserved(stack,2)
  response=Stream(data.client(1),data.upload(1,'dm')).complete()
  error(response,507,'INSUFFICIENT_STORAGE')
  record(rows,'capacity-denied',status=507,reserved=50_000_000,new_metadata=data.metadata()-before)
  streams.pop().abort();reserved(stack,1)
  require(Stream(data.client(1),data.upload(1,'dm')).complete()['status']==201)
  record(rows,'capacity-release-retry',status=201,new_metadata=data.metadata()-before)
 finally:
  for stream in streams:stream.abort()
 clean(stack);record(rows,'capacity-baseline',reserved=0,inflight=0,staging=0)
