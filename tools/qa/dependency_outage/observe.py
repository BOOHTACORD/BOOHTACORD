"""Bounded public counters, safe error contracts and private-memory fixture IDs."""
import json
import time
import urllib.request
from tools.qa.ws_session.measure import require,until,active
from tools.qa.ws_session.client import Client

def error(response,code):
 require(response['status']==503 and response['body']['error']['code']==code)
 h=response['headers'];require(h.get('Cache-Control')=='no-store' and h.get('Retry-After')=='1' and not h.get('Set-Cookie'))

def timed(call,code):
 start=time.monotonic();r=call();elapsed=time.monotonic()-start;error(r,code)
 require(4.5<=elapsed<7);return round(elapsed,3)

def metrics():
 with urllib.request.urlopen('http://127.0.0.1:4820/metrics',timeout=8) as r:raw=r.read(2_000_001)
 require(len(raw)<=2_000_000)
 return {line.split()[0]:float(line.split()[1]) for line in raw.decode().splitlines() if line and not line.startswith('#')}

def resources(stack):
 m=metrics();r=dict(rss_bytes=int(m['process_resident_memory_bytes']),fds=int(m['process_open_fds']),goroutines=int(m['go_goroutines']),db_connections=int(stack.sql("SELECT count(*) FROM pg_stat_activity WHERE datname='qa'")))
 require(r['rss_bytes']<700*1024**2 and r['fds']<1024 and r['goroutines']<3000 and r['db_connections']<64)
 return r

def prepare(stack):
 c=Client();require(c.request('POST','/api/v1/auth/login',dict(login='qa_admin',password=stack.password))['status']==204)
 category=c.request('POST','/api/v1/admin/categories',dict(name='Dependency fault fixture'));require(category['status']==201)
 channels={}
 for kind in ('TEXT','VOICE'):
  r=c.request('POST','/api/v1/admin/categories/'+category['body']['id']+'/channels',dict(name='Fault '+kind,kind=kind));require(r['status']==201);channels[kind]=r['body']['id']
 users=json.loads(stack.sql("SELECT json_agg(id ORDER BY login) FROM users WHERE login IN ('qa_ws_1','qa_ws_2')"))
 pair=Client(stack.cookies[0][0]).request('POST','/api/v1/direct-messages',dict(participant_id=users[1]));require(pair['status']==201)
 return channels,pair['body']['id']
