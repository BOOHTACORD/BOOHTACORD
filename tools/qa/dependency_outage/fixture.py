"""Label-owned real Redis-backed SFU; faults never touch a foreign deployment."""
import contextlib
import subprocess
import time
from tools.qa.ws_session.fixture import Stack as Base
from tools.qa.critical_client_acceptance.stack import REDIS_IMAGE
from tools.qa.client_lifecycle.stack import ready

class Stack(Base):
 def container(self,role,image,*args,**options):
  if role=='sfu':
   super().container('redis',REDIS_IMAGE,command=('redis-server','--save','','--appendonly','no','--protected-mode','no'))
   config=self.work/'sfu-config/livekit.yaml'
   config.write_text(config.read_text()+'\nredis:\n  address: '+self.owner+'-redis:6379\n')
  return super().container(role,image,*args,**options)
 @contextlib.contextmanager
 def pause(self,role):
  if role not in ('db','redis','sfu'):raise ValueError('Unapproved dependency')
  target=self.owned(role);subprocess.run(['docker','pause',target],check=True,stdout=subprocess.DEVNULL)
  try:yield
  finally:subprocess.run(['docker','unpause',self.owned(role)],check=True,stdout=subprocess.DEVNULL)
 @contextlib.contextmanager
 def locked(self,table):
  if table not in ('messages','direct_message_messages'):raise ValueError('Unapproved table')
  statement="SET application_name='qa-outage-lock';BEGIN;LOCK TABLE "+table+" IN ACCESS EXCLUSIVE MODE;SELECT pg_sleep(45);ROLLBACK;"
  process=subprocess.Popen(['docker','exec','-i',self.owned('db'),'psql','-U','qa','-d','qa','-v','ON_ERROR_STOP=1'],stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,text=True)
  process.stdin.write(statement);process.stdin.close()
  try:
   for _ in range(50):
    if self.sql("SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid WHERE a.application_name='qa-outage-lock' AND l.mode='AccessExclusiveLock' AND l.granted")=='1':break
    time.sleep(.1)
   else:raise RuntimeError('Owned lock did not start')
   yield
  finally:
   self.sql("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name='qa-outage-lock'");process.wait(timeout=10)
 def process(self,role,op):
  if role not in ('redis','sfu') or op not in ('stop','start'):raise ValueError('Unapproved process fault')
  subprocess.run(['docker',op,self.owned(role)],check=True,stdout=subprocess.DEVNULL)
  if op=='start':
   if role=='sfu':ready('http://127.0.0.1:4880')
   else:
    for _ in range(100):
     if subprocess.run(['docker','exec',self.owned('redis'),'redis-cli','ping'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:break
     time.sleep(.1)
    else:raise RuntimeError('Owned Redis did not recover')
