"""Manually paced actual multipart bodies; no fake server transport or time."""
import socket
from .client import receive

END=b'\r\n--qa-upload--\r\n'

class Stream:
 def __init__(self,client,path,size=32768,*,chunked=False,name='fixture.bin',payload=None):
  if not path.startswith('/api/v1/') or '://' in path:raise ValueError('Only owned API paths are permitted')
  if any(c in name for c in ['\r','\n','"']):raise ValueError('Unsafe fixture filename')
  self.connection=client.connection();self.payload=payload
  if payload is not None:size=len(payload)
  self.size=size;self.sent=0;self.chunked=chunked
  self.start=('--qa-upload'+'\r\nContent-Disposition: form-data; name="file"; filename="'+name+'"\r\nContent-Type: application/octet-stream\r\n\r\n').encode()
  self.connection.putrequest('POST',path)
  headers={'Origin':client.origin,'Cookie':client.cookie,'Content-Type':'multipart/form-data; boundary=qa-upload'}
  if chunked:headers['Transfer-Encoding']='chunked'
  else:headers['Content-Length']=str(len(self.start)+size+len(END))
  for key,value in headers.items():self.connection.putheader(key,value)
  self.connection.endheaders();self.connection.auto_open=0;self.send(self.start)
 def send(self,data):
  if self.chunked:self.connection.send(format(len(data),'x').encode()+b'\r\n'+data+b'\r\n')
  else:self.connection.send(data)
 def progress(self,count=8192):
  count=min(count,self.size-self.sent)
  if count:self.send(self.payload[self.sent:self.sent+count] if self.payload is not None else b'x'*count);self.sent+=count
 def complete(self):
  try:
   while self.sent<self.size:self.progress(min(65536,self.size-self.sent))
   self.send(END)
   if self.chunked:self.connection.send(b'0\r\n\r\n')
  except (BrokenPipeError,ConnectionResetError):pass
  return self.reply()
 def reply(self):
  try:return receive(self.connection.getresponse())
  finally:self.connection.close()
 def abort(self):
  if self.connection.sock:
   try:self.connection.sock.shutdown(socket.SHUT_RDWR)
   except OSError:pass
  self.connection.close()
