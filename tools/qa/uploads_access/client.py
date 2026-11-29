"""Bounded local-only HTTP; credentials and JSON data stay in process memory."""
import hashlib
import http.client
from http.cookies import SimpleCookie
import json
import ssl

PORTS=((4910,4920),(4930,4940))
CODES={'UNAUTHENTICATED','RATE_LIMITED','UPLOAD_CONCURRENCY_LIMITED','UPLOAD_TIMEOUT',
       'ATTACHMENT_TOO_LARGE','INSUFFICIENT_STORAGE','VALIDATION_FAILED','NOT_FOUND',
       'CONFLICT','DIRECT_MESSAGE_UNAVAILABLE','ATTACHMENT_UNAVAILABLE','INTERNAL'}
HEADERS=('Cache-Control','Retry-After','Connection','Content-Type','Content-Disposition','X-Content-Type-Options')

class Client:
 def __init__(self,cookie='',ports=PORTS[0]):
  if ports not in PORTS:raise ValueError('Only owned fixture ports are permitted')
  self.ports,self.cookie=ports,cookie
  self.origin='https://localhost:'+str(ports[0])
 def connection(self,direct=False,timeout=12):
  if direct:return http.client.HTTPConnection('127.0.0.1',self.ports[1],timeout=timeout)
  return http.client.HTTPSConnection('localhost',self.ports[0],timeout=timeout,
                                    context=ssl._create_unverified_context())
 def request(self,method,path,body=None,*,direct=False,source=None,origin=None,capture=False):
  if not path.startswith('/api/v1/') or '://' in path:raise ValueError('Only owned API paths are permitted')
  data=body if isinstance(body,bytes) else json.dumps(body).encode() if body is not None else None
  headers={'Cookie':self.cookie,'Origin':origin or self.origin,
           'Content-Type':'application/octet-stream' if isinstance(body,bytes) else 'application/json'}
  if source is not None:
   if not direct:raise ValueError('Logical source headers are private-fixture only')
   headers['X-Forwarded-For']=source
  connection=self.connection(direct)
  try:
   connection.request(method,path,data,headers)
   response=connection.getresponse()
   if capture and response.headers.get('Set-Cookie'):
    cookie=SimpleCookie(response.headers['Set-Cookie'])['vp_session']
    if not(cookie['secure'] and cookie['httponly'] and cookie['samesite'].lower()=='lax'):
     raise AssertionError('Unsafe session cookie')
    self.cookie=cookie.key+'='+cookie.value
   return receive(response)
  finally:connection.close()
 def login(self,password,login='qa_admin'):
  response=self.request('POST','/api/v1/auth/login',dict(login=login,password=password),capture=True)
  if response['status']!=204:raise AssertionError('Owned fixture login failed')
  return self


def receive(response):
 raw=response.read(26_000_001)
 if len(raw)>26_000_000:raise AssertionError('Owned response exceeded its bound')
 structured='application/json' in response.headers.get('Content-Type','')
 body=json.loads(raw) if raw and structured else None
 code=body.get('error',{}).get('code') if isinstance(body,dict) else None
 return dict(status=response.status,body=body,code=code if code in CODES else 'OTHER' if code else None,
             bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest(),cookie=bool(response.headers.get('Set-Cookie')),
             headers={name:response.headers.get(name,'') for name in HEADERS})
