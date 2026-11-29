"""Real idle60s and progress-preserving900s maximum through production Caddy."""
from concurrent.futures import ThreadPoolExecutor
import http.client
import threading
import time
from .stream import Stream
from .observe import clean,error,files,record,require,reserved


def observe(stream,progress):
 started=time.monotonic();done=threading.Event();ticks=[]
 stream.connection.sock.settimeout(950)
 def receive():
  try:return stream.reply(),time.monotonic()-started
  finally:done.set()
 try:
  if progress:
   with ThreadPoolExecutor(max_workers=1) as worker:
    result=worker.submit(receive)
    previous=started
    while not done.wait(15):
     now=time.monotonic();ticks.append(now-previous);previous=now
     try:stream.progress(1024)
     except (OSError,http.client.HTTPException):
      if not done.wait(2):raise
    response,elapsed=result.result()
  else:response,elapsed=receive()
  error(response,408,'UPLOAD_TIMEOUT')
  require('close' in response['headers']['Connection'].lower())
  if progress:require(895<=elapsed<=930 and len(ticks)>=50 and max(ticks)<45)
  else:require(59<=elapsed<=75)
  return dict(status=408,code='UPLOAD_TIMEOUT',cookie=False,seconds=round(elapsed,3),
              progress_ticks=len(ticks),max_progress_gap=round(max(ticks,default=0),3),bytes_sent=stream.sent)
 finally:stream.abort()


def run(stack,data):
 before=data.metadata()
 idle=Stream(data.client(0),data.upload(0),size=1000000);idle.progress()
 maximum=Stream(data.client(1),data.upload(1,'dm'),size=1000000);maximum.progress()
 reserved(stack,2)
 print('stage=uploads-real-idle-and-maximum-started',flush=True)
 rows=[]
 with ThreadPoolExecutor(max_workers=2) as workers:
  first=workers.submit(observe,idle,False)
  second=workers.submit(observe,maximum,True)
  record(rows,'idle-timeout',**first.result(timeout=90))
  print('stage=uploads-real-idle-passed',flush=True)
  record(rows,'maximum-timeout',**second.result(timeout=950))
 clean(stack);require(data.metadata()==before and files(stack)==dict(staging=0,stored=0))
 record(rows,'timer-baseline',inflight=0,reserved=0,staging=0,new_metadata=0)
 return rows
