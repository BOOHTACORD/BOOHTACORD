"""Real publication, pair-only ACL, safe download/preview and archive semantics."""
import struct
import zlib
import hashlib
import uuid
from .client import Client
from .stream import Stream
from .observe import clean,files,record,require

def chunk(kind,data):
 return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data))
PNG=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',1,1,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b'\x00\xff\x00\x00'))+chunk(b'IEND',b'')


def publish(client,target,ident):
 return client.request('POST',target+'/messages',dict(client_message_id=str(uuid.uuid4()),body='',attachment_ids=[ident]))


def counts(stack):
 return stack.sql('SELECT (SELECT count(*) FROM messages),(SELECT count(*) FROM direct_message_messages),'
                  '(SELECT count(*) FROM message_attachments),(SELECT count(*) FROM direct_message_attachments)')


def run(stack,data,rows):
 stack.restart()
 for index,kind in ((120,'text'),(121,'dm')):
  client=data.client(index);target=data.target(index,kind)
  upload=Stream(client,target+'/attachments',payload=PNG,name='../../fixture.png').complete()
  require(upload['status']==201);ident=upload['body']['id'];path=target+'/attachments/'+ident
  require(client.request('GET',path)['status']==404)
  before=counts(stack)
  require(publish(data.client(0),target,ident)['status']==404)
  wrong=data.target(index,kind,channel=1) if kind=='text' else data.target(122,'dm')
  require(publish(client,wrong,ident)['status']==404 and counts(stack)==before)
  record(rows,kind+'-publish-ownership',denied=2,unchanged=True)
  message=publish(client,target,ident);require(message['status']==201);message=message['body']['id']
  download=client.request('GET',path);require(download['status']==200 and download['sha256']==hashlib.sha256(PNG).hexdigest())
  headers=download['headers'];require(headers['Content-Type']=='application/octet-stream'
   and headers['Content-Disposition'].startswith('attachment;') and headers['X-Content-Type-Options']=='nosniff'
   and 'no-store' in headers['Cache-Control'])
  preview=client.request('GET',path+'/preview');require(preview['status']==200 and preview['bytes']>0
   and preview['headers']['Content-Type']=='image/png' and preview['headers']['X-Content-Type-Options']=='nosniff')
  require(client.request('GET',wrong+'/attachments/'+ident)['status']==404)
  require(Client(ports=stack.ports).request('GET',path)['status']==401)
  key=stack.sql("SELECT storage_key FROM attachments WHERE id='"+ident+"'")
  require(bool(uuid.UUID(key)) and key not in upload['body']['original_name'])
  require(client.request('GET',target+'/attachments/'+key)['status']==404)
  record(rows,kind+'-download-preview',status=200,preview=200,hash_match=True,safe_headers=True)
  if kind=='dm':
   require(data.client(0).request('GET',path)['status']==200)
   for outsider in (data.client(123),data.admin):
    for suffix in ('/attachments/'+ident,'/attachments/'+ident+'/preview','/messages','/search?query=fixture'):
     require(outsider.request('GET',target+suffix)['status']==404)
   record(rows,'dm-private-pair',denied=8,peer_status=200)
  require(client.request('DELETE',target+'/messages/'+message)['status']==204)
  require(client.request('GET',path)['status']==client.request('GET',path+'/preview')['status']==404)
  record(rows,kind+'-deleted-message',download=404,preview=404)
 for offset,(name,payload) in enumerate((('fixture.html',b'<script>throw 1</script>'),
                                        ('fixture.svg',b'<svg xmlns="http://www.w3.org/2000/svg"><script>throw 1</script></svg>'))):
  client=data.client(130+offset);target=data.target(130+offset)
  upload=Stream(client,target+'/attachments',name=name,payload=payload).complete();require(upload['status']==201)
  ident=upload['body']['id'];require(publish(client,target,ident)['status']==201)
  response=client.request('GET',target+'/attachments/'+ident)
  require(response['status']==200 and response['sha256']==hashlib.sha256(payload).hexdigest()
   and response['headers']['Content-Type']=='application/octet-stream'
   and response['headers']['Content-Disposition'].startswith('attachment;')
   and response['headers']['X-Content-Type-Options']=='nosniff')
  require(client.request('GET',target+'/attachments/'+ident+'/preview')['status']==404)
  record(rows,name+'-download-only',status=200,preview=404,safe_headers=True)
 client=data.client(140);target=data.target(140);channel=data.channels[0]
 upload=Stream(client,target+'/attachments').complete();require(upload['status']==201)
 ident=upload['body']['id'];require(publish(client,target,ident)['status']==201)
 archive='/api/v1/archives/text-channels/'+channel+'/attachments/'+ident
 for readonly in (False,True):
  stack.sql("UPDATE channels SET archived_at=now(),readonly_archive="+str(readonly).lower()+" WHERE id='"+channel+"'")
  require(client.request('GET',target+'/attachments/'+ident)['status']==404)
  require(client.request('GET',archive)['status']==(200 if readonly else 404))
  require(Stream(client,target+'/attachments').complete()['status']==404)
  record(rows,'readonly-archive' if readonly else 'hard-archive',normal=404,archive=200 if readonly else 404,upload=404)
 clean(stack);record(rows,'access-baseline',inflight=0,reserved=0,staging=0,stored=files(stack)['stored'])
