"""Revoke and resource changes between body admission and metadata commit."""
from .stream import Stream
from .observe import clean,error,files,record,require,reserved


def run(stack,data,rows):
 stack.restart()
 for offset,kind in enumerate(('text','dm')):
  for step,change in enumerate(('logout','expired','revoked','blocked','target')):
   index=40+offset*10+step;client=data.client(index);before=data.metadata()
   stream=Stream(client,data.upload(index,kind));stream.progress();reserved(stack,1)
   actor=data.users[index]
   if change=='logout':require(client.request('POST','/api/v1/auth/logout')['status']==204)
   elif change in ('expired','revoked'):
    field="expires_at=now()-interval '1 second'" if change=='expired' else 'revoked_at=now()'
    stack.sql("UPDATE sessions SET "+field+" WHERE user_id='"+actor+"'")
   elif change=='blocked':stack.sql("UPDATE users SET blocked_at=now() WHERE id='"+actor+"'")
   elif kind=='text':stack.sql("UPDATE channels SET archived_at=now() WHERE id='"+data.channels[0]+"'")
   else:stack.sql("UPDATE users SET blocked_at=now() WHERE id='"+data.users[0]+"'")
   response=stream.complete();error(response,404,'NOT_FOUND');clean(stack)
   require(data.metadata()==before and files(stack)['stored']==before)
   stale=client.request('GET','/api/v1/me') if change in ('logout','expired','revoked','blocked') else None
   if stale:require(stale['status']==401 and not stale['cookie'])
   record(rows,kind+'-commit-'+change,status=404,new_metadata=0,reserved=0,
          stale_status=stale['status'] if stale else None)
   if change=='blocked':stack.sql("UPDATE users SET blocked_at=NULL WHERE id='"+actor+"'")
   if change=='target':
    if kind=='text':stack.sql("UPDATE channels SET archived_at=NULL WHERE id='"+data.channels[0]+"'")
    else:stack.sql("UPDATE users SET blocked_at=NULL WHERE id='"+data.users[0]+"'")
   if change=='logout':
    require(Stream(data.client(index,1),data.upload(index,kind)).complete()['status']==201)
    record(rows,kind+'-sibling-session',status=201)
 clean(stack);record(rows,'revoke-baseline',inflight=0,reserved=0,staging=0)
