"""Only independent synthetic users, pairs and cookies in the private fixture DB."""
import base64
import hashlib
import json
import secrets
from .client import Client

class Data:
 def __init__(self,stack,count=600):
  if not 16<=count<=600:raise ValueError('Bounded independent account count required')
  self.stack=stack;self.admin=Client(ports=stack.ports).login(stack.password)
  self.admin_id=stack.sql("SELECT id FROM users WHERE login='qa_admin'")
  stack.sql("INSERT INTO users(id,login,display_name,password_hash,role) "
            "SELECT gen_random_uuid(),'qa_up_'||lpad(i::text,4,'0'),'Synthetic uploader',a.password_hash,'MEMBER' "
            "FROM users a CROSS JOIN generate_series(0,"+str(count-1)+")i WHERE a.login='qa_admin'")
  rows=json.loads(stack.sql("SELECT json_agg(json_build_object('id',id,'login',login) ORDER BY login) FROM users WHERE login LIKE 'qa_up_%'"))
  self.users=[row['id'] for row in rows];self.cookies=[];statements=[]
  for actor in self.users:
   values=[]
   for _ in range(3):
    raw=secrets.token_bytes(32);token=base64.urlsafe_b64encode(raw).rstrip(b'=').decode()
    values.append('vp_session='+token)
    statements.append("INSERT INTO sessions(token_digest,user_id,expires_at) VALUES(decode('"+hashlib.sha256(raw).hexdigest()+"','hex'),'"+actor+"',now()+interval '1 hour')")
   self.cookies.append(values)
  stack.sql(';'.join(statements))
  first=self.users[0]
  stack.sql("INSERT INTO direct_messages(id,participant_one_id,participant_two_id) SELECT gen_random_uuid(),"
            "LEAST('"+first+"'::uuid,id),GREATEST('"+first+"'::uuid,id) FROM users WHERE login LIKE 'qa_up_%' AND id<>'"+first+"'")
  rows=json.loads(stack.sql("SELECT json_agg(json_build_object('id',id,'one',participant_one_id,'two',participant_two_id)) FROM direct_messages"))
  self.pairs={next(x for x in (r['one'],r['two']) if x!=first):r['id'] for r in rows}
  self.pairs[first]=self.pairs[self.users[1]]
  category=self.admin.request('POST','/api/v1/admin/categories',dict(name='Upload security'))
  if category['status']!=201:raise AssertionError('Owned category creation failed')
  category=category['body']['id']
  self.channels=[]
  for i in range(2):
   result=self.admin.request('POST','/api/v1/admin/categories/'+category+'/channels',dict(name='Upload fixture '+str(i),kind='TEXT'))
   if result['status']!=201:raise AssertionError('Owned channel creation failed')
   self.channels.append(result['body']['id'])
 def client(self,index,slot=0):return Client(self.cookies[index][slot],self.stack.ports)
 def target(self,index=0,kind='text',channel=0):
  if kind=='text':return '/api/v1/channels/'+self.channels[channel]
  return '/api/v1/direct-messages/'+self.pairs[self.users[index]]
 def upload(self,index=0,kind='text',channel=0):return self.target(index,kind,channel)+'/attachments'
 def metadata(self):return int(self.stack.sql('SELECT count(*) FROM attachments'))
