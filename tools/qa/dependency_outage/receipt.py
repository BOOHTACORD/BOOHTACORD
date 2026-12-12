"""Finite fault matrix; omissions, late commits, false empty and weak recovery fail."""
import math
from .observe import require
ORDER=['database-concurrent']+['database-cycle-'+str(i) for i in range(3)]+['database-connections-reset',
 'text-locked-write','dm-locked-write','database-baseline','media-connected','redis-pause','sfu-pause',
 'redis-process-restart','sfu-process-restart','media-baseline','api-process-restart','metrics-privacy']
ORDER+=['fanout-fault-repeat-'+str(i) for i in range(3)]+['final-baseline']

def validate(rows):
 require([r['case'] for r in rows]==ORDER)
 for r in rows:
  name=r['case']
  if name in ('media-connected','redis-pause','sfu-pause'):
   require(type(r.get('attempts')) is int and 1<=r['attempts']<=4)
   elapsed=r.get('recovery_seconds')
   require(type(elapsed) in (int,float) and math.isfinite(elapsed) and 0<=elapsed<25)
  if name=='database-concurrent':require(r['denied']==6 and r['cookie'] is False)
  elif name.startswith('database-cycle-'):
   require(r['status']==503 and 4.5<=r['seconds']<7 and r['close_code']==1013 and r['recovered']==200)
  elif name=='database-connections-reset':require(r['recovered']==200 and r['cookie'] is False and 1<=r['attempts']<=8)
  elif name.endswith('-locked-write'):
   require(r['status']==503 and 4.5<=r['seconds']<7 and r['late_commits']==r['duplicates']==0 and r['retry']==201)
  elif name=='media-connected':require(r['participants']==1)
  elif name.endswith('-pause'):
   require(r['status']==503 and 0<r['seconds']<7 and r['false_empty']==0 and r['http_independent']==201 and r['recovered']==200)
  elif name in ('redis-process-restart','sfu-process-restart'):require(r['stopped']==503 and r['rejoined']==200 and r['participants']==1 and 1<=r['attempts']<=4 and r['seconds']<25)
  elif name=='api-process-restart':require(r['authenticated']==200 and r['replayed']==201 and r['preserved'] is True)
  elif name=='metrics-privacy':require(r['series']>0)
  elif name.startswith('fanout-fault-repeat-'):
   require(r['deliveries']>0 and r['errors']==0 and r['p95_ms']<500 and r['cleanup'] is True)
  elif name.endswith('-baseline'):require(r['active']==0)
  if 'resources' in r:
   v=r['resources'];require(v['rss_bytes']<700*1024**2 and v['fds']<1024 and v['goroutines']<3000 and v['db_connections']<64)
 return rows
