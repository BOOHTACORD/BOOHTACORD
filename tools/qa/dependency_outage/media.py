"""Redis and SFU faults use one real ICE/data-connected browser participant."""
import time
from tools.qa.ws_session.client import Client
from tools.qa.ws_session.roster import Peer
from tools.qa.ws_session.measure import healthy,drain,until,require
from .observe import resources

def run(root,stack,driver,channels,rows):
 client=Client(stack.cookies[0][0]);lease=None;peer=Peer(root)
 def create():
  r=client.request('POST','/api/v1/voice/channels/'+channels['VOICE']+'/leases',{});require(r['status']==201);return r['body']['id']
 def credential():
  r=client.request('POST','/api/v1/voice/leases/'+lease+'/credential');require(r['status']==200);return dict(url=r['body']['url'],token=r['body']['token'])
 def recover_peer():
  started=time.monotonic();attempts=0
  while time.monotonic()-started<25 and attempts<4:
   attempts+=1
   try:
    require(peer.ask('connect',**credential())['connected']);return attempts,round(time.monotonic()-started,3)
   except AssertionError:
    if time.monotonic()-started>=25:raise
    time.sleep(1)
  raise AssertionError('Media rejoin recovery budget exhausted')
 def present():
  r=client.request('GET','/api/v1/voice/participants')
  return r['status']==200 and sum(len(c['participants']) for c in r['body']['channels'])==1
 try:
  lease=create();require(peer.ask('connect',**credential())['connected']);ids=healthy(driver,[client.cookie],roster=True)
  until(present,15);rows.append(dict(case='media-connected',participants=1))
  for role in ('redis','sfu'):
   before=len(driver.ask('snapshot',ids=ids)[0]['samples'])
   with stack.pause(role):
    time.sleep(.4);start=time.monotonic();r=client.request('GET','/api/v1/voice/participants');elapsed=time.monotonic()-start
    require(r['status']==503 and r['body']['error']['code']=='VOICE_PRESENCE_UNAVAILABLE' and elapsed<7)
    require(not r['headers'].get('Set-Cookie') and r['headers'].get('Cache-Control')=='no-store')
    until(lambda:any(s['unavailable'] for s in driver.ask('snapshot',ids=ids)[0]['samples'][before:]),15)
    samples=driver.ask('snapshot',ids=ids)[0]['samples'][before:];require(all(s['unavailable'] or s['participants']==1 for s in samples))
    require(client.request('GET','/api/v1/me')['status']==200)
    import uuid
    write=client.request('POST','/api/v1/channels/'+channels['TEXT']+'/messages',dict(client_message_id=str(uuid.uuid4()),body='synthetic independent write'))
    require(write['status']==201)
   # Keep distinct frames for the public failure location; never expose credentials.
   peer.ask('disconnect')
   connected=peer.ask('connect',**credential())
   require(connected['connected'])
   until(present,20)
   rows.append(dict(case=role+'-pause',status=503,seconds=round(elapsed,3),false_empty=0,http_independent=201,recovered=200,resources=resources(stack)))
  for role in ('redis','sfu'):
   peer.ask('disconnect');require(client.request('DELETE','/api/v1/voice/leases/'+lease)['status']==204);lease=None
   stack.process(role,'stop')
   try:
    time.sleep(.4);r=client.request('GET','/api/v1/voice/participants');require(r['status']==503)
   finally:stack.process(role,'start')
   lease=create();attempts,elapsed=recover_peer();until(present,20)
   rows.append(dict(case=role+'-process-restart',stopped=503,rejoined=200,participants=1,attempts=attempts,seconds=elapsed))
 finally:
  peer.close()
  if lease:client.request('DELETE','/api/v1/voice/leases/'+lease)
  drain(driver)
 rows.append(dict(case='media-baseline',active=0,resources=resources(stack)))
