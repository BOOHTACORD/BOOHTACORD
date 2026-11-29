"""Own only private PostgreSQL, API, tmpfs and production Caddy on fixed ports."""
import ipaddress
import json
import re
import ssl
import subprocess
import time
import urllib.request
from tools.qa.client_lifecycle.stack import Stack as Base
from tools.qa.client_lifecycle.services import LABEL,local_docker,ports_available,read_only_directory_mount,remove_owned
from .client import PORTS

class Stack(Base):
 def __init__(self,root,work,ports=PORTS[0],owner=None,capacity=8*1024**3):
  super().__init__(root,work)
  if ports not in PORTS or capacity not in (8*1024**3,2147483648+51000000):raise ValueError('Invalid fixture boundary')
  if owner is not None:self.owner=owner
  if not re.fullmatch('qa-client-[0-9a-f]{16}',self.owner):raise ValueError('Invalid owner')
  self.ports=ports;self.prefix=self.owner+('-upload' if ports==PORTS[0] else '-timer')
  self.image=self.prefix+'-api';self.volume=self.prefix+'-attachments';self.capacity=capacity
  self.keeper=self.prefix+'-keeper';self.environment={k:v for k,v in self.environment.items() if not k.startswith('OTEL_')}
  self.environment.update(DATABASE_URL='postgres://qa:qa-disposable-only@'+self.prefix+'-db:5432/qa?sslmode=disable',
                          PUBLIC_ORIGIN='https://localhost:'+str(ports[0]),LIVEKIT_PRIVATE_HTTP_URL='http://127.0.0.1:9')
 def command(self,*args,**options):
  return subprocess.run(args,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,**options)
 def name(self,role):return self.prefix+'-'+role
 def owned(self,role):
  name=self.name(role)
  value=subprocess.check_output(['docker','inspect',name,'--format','{{index .Config.Labels "'+LABEL+'"}}'],text=True).strip()
  if value!=self.owner:raise ValueError('Foreign resource')
  return name
 def container(self,role,image,*args,command=()):
  name=self.name(role);self.resources.append(('container',name))
  self.command('docker','run','-d','--name',name,'--label',LABEL+'='+self.owner,'--cpus=2','--memory=1g',
               '--network',self.prefix,*args,image,*command)
 def sql(self,statement):
  result=subprocess.run(['docker','exec','-i',self.owned('db'),'psql','-Atq','-U','qa','-d','qa','-v','ON_ERROR_STOP=1'],
                        input=statement,text=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
  if result.returncode:raise RuntimeError('Owned SQL failed')
  return result.stdout.strip()
 def start(self):
  local_docker();ports_available(self.ports)
  self.resources.append(('network',self.prefix))
  self.command('docker','network','create','--label',LABEL+'='+self.owner,self.prefix)
  self.container('db','postgres:17.6-alpine','--tmpfs','/var/lib/postgresql/data','-e','POSTGRES_DB=qa','-e','POSTGRES_USER=qa','-e','POSTGRES_PASSWORD=qa-disposable-only')
  self.command('docker','exec',self.owned('db'),'sh','-c','until pg_isready -U qa -d qa >/dev/null; do sleep .2; done')
  self.resources.append(('image',self.image))
  subprocess.run(['docker','build','--label',LABEL+'='+self.owner,'--tag',self.image,'--file',str(self.root/'backend/Dockerfile'),str(self.root/'backend')],check=True,stdout=subprocess.DEVNULL)
  base=['docker','run','--rm','--network',self.prefix,'--label',LABEL+'='+self.owner,'-e','DATABASE_URL='+self.environment['DATABASE_URL']]
  self.command(*base,'--entrypoint','/migrate',self.image)
  self.command(*base,'-i','--entrypoint','/bootstrap-admin',self.image,'--login','qa_admin','--password-stdin',input=self.password+'\n',text=True)
  self.resources.append(('volume',self.volume))
  self.command('docker','volume','create','--label',LABEL+'='+self.owner,'--opt','type=tmpfs','--opt','device=tmpfs',
               '--opt','o=size='+str(self.capacity)+',uid=65532,gid=65532,mode=700',self.volume)
  self.container('keeper','postgres:17.6-alpine','-v',self.volume+':/attachments',command=('sleep','3600'))
  directory=self.work/'caddy';directory.mkdir()
  (directory/'Caddyfile').write_text('{\n admin off\n auto_https disable_redirects\n local_certs\n}\n'+(self.root/'deploy/caddy/Caddyfile').read_text())
  self.container('proxy','caddy:2.10.0-alpine','--publish','127.0.0.1:'+str(self.ports[0])+':'+str(self.ports[0]),
                 '-e','PUBLIC_HOST=localhost:'+str(self.ports[0]),*read_only_directory_mount(directory,'/etc/caddy'))
  trusted=['127.0.0.1/32']
  for network in ['bridge',self.prefix]:
   values=json.loads(subprocess.check_output(['docker','network','inspect',network],text=True))
   trusted.extend(str(ipaddress.ip_address(c['Gateway']))+'/32' for c in values[0]['IPAM']['Config'] if c.get('Gateway'))
  proxy=json.loads(subprocess.check_output(['docker','inspect',self.owned('proxy')],text=True))[0]
  trusted.append(proxy['NetworkSettings']['Networks'][self.prefix]['IPAddress']+'/32')
  self.environment['TRUSTED_PROXY_CIDRS']=','.join(dict.fromkeys(trusted))
  self.start_api();self.ready('https://localhost:'+str(self.ports[0])+'/api/v1/health')
 def start_api(self):
  args=['--network-alias','api','--publish','127.0.0.1:'+str(self.ports[1])+':8080','-v',self.volume+':/attachments']
  for key,value in self.environment.items():args.extend(['-e',key+'='+value])
  self.container('api',self.image,*args);self.api=self.name('api')
  self.ready('http://127.0.0.1:'+str(self.ports[1])+'/api/v1/health')
 def ready(self,url):
  for _ in range(150):
   try:
    with urllib.request.urlopen(url,context=ssl._create_unverified_context(),timeout=1) as response:
     if response.status==200:return
   except OSError:time.sleep(.2)
  raise RuntimeError('Owned service readiness failed')
 def restart(self):
  self.stop_api();self.start_api();self.ready(self.environment['PUBLIC_ORIGIN']+'/api/v1/health')
 def close(self):
  failures=[]
  for kind,name in reversed(self.resources):
   exists=subprocess.run(['docker',kind,'inspect',name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0
   if exists:
    try:remove_owned(name,self.owner,kind)
    except Exception:failures.append(kind)
  self.resources.clear();self.api=None
  if failures:raise RuntimeError('Owned resource cleanup failed')
