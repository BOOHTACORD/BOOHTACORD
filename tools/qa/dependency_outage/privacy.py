"""Reject identifiers/secrets in all public metric labels, not only WS gauges."""
import re
import urllib.request
from .observe import require
FORBIDDEN={'login','username','user_id','account_id','session_id','session_token','cookie','token','dm_id','channel_id','ip','ip_address','remote_addr','source_ip'}

def validate(raw,private=()):
 require(not any(value and value in raw for value in private));seen={};series=0
 for line in raw.splitlines():
  if not line or line.startswith('#'):continue
  series+=1
  for key,value in re.findall(r'(\w+)="((?:[^"\\]|\\.)*)"',line):
   require(key not in FORBIDDEN and len(value)<=180)
   require(not re.search(r'(?i)[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|(?:\d{1,3}\.){3}\d{1,3}|qa_(?:ws|load)_\d|[0-9]{20}',value))
   seen.setdefault(key,set()).add(value);require(len(seen[key])<=128)
 require(series>0);return series

def run(stack):
 with urllib.request.urlopen('http://127.0.0.1:4820/metrics',timeout=8) as r:raw=r.read(2_000_001)
 require(len(raw)<=2_000_000)
 return validate(raw.decode(),[stack.password]+[c.removeprefix('vp_session=') for group in stack.cookies for c in group])
