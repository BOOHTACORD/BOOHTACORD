"""Actual byte limits, chunked transport and interrupted-body cleanup."""
from .stream import Stream
from .observe import clean,error,files,record,require


def run(stack,data,rows):
 stack.restart();before=data.metadata()
 for index,kind in ((100,'text'),(101,'dm')):
  client=data.client(index);path=data.upload(index,kind)
  for size,chunked,status in ((25_000_000,False,201),(25_000_001,False,413),
                               (25_000_001,True,413),(32768,True,201)):
   response=Stream(client,path,size,chunked=chunked).complete()
   require(response['status']==status)
   if status==413:error(response,413,'ATTACHMENT_TOO_LARGE')
   else:require(response['body']['byte_size']==size)
   record(rows,kind+'-bytes-'+str(size)+('-chunked' if chunked else ''),status=status,bytes=size)
  stream=Stream(client,path,size=100000);stream.progress();stream.abort()
  clean(stack)
 require(data.metadata()-before==4 and files(stack)['stored']==data.metadata())
 record(rows,'body-baseline',new_metadata=4,inflight=0,reserved=0,staging=0)
