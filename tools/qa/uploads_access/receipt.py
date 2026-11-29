"""Complete ordered acceptance; finite policy and independently checked outcomes."""
from .observe import require
POLICY=dict(max_bytes=25_000_000,per_account=2,deployment=16,account_rate=10,source_rate=200,
            global_rate=5000,window_seconds=300,idle_seconds=60,maximum_seconds=900)
ORDER=['account-slots','account-release-retry','global-slots','global-release-retry','concurrency-baseline',
       'account-rate','source-rate','proxy-source-rate','global-rate','global-rate-retained',
       'rate-window-recovered','rate-baseline']
for kind in ('text','dm'):
 ORDER += [kind+'-bytes-'+suffix for suffix in ('25000000','25000001','25000001-chunked','32768-chunked')]
ORDER += ['body-baseline']
for kind in ('text','dm'):
 ORDER += [kind+'-commit-logout',kind+'-sibling-session']
 ORDER += [kind+'-commit-'+change for change in ('expired','revoked','blocked','target')]
ORDER += ['revoke-baseline','text-publish-ownership','text-download-preview','text-deleted-message',
          'dm-publish-ownership','dm-download-preview','dm-private-pair','dm-deleted-message',
          'fixture.html-download-only','fixture.svg-download-only','hard-archive','readonly-archive','access-baseline',
          'capacity-denied','capacity-release-retry','capacity-baseline','idle-timeout','maximum-timeout','timer-baseline','final-baseline']


def validate(rows):
 require([r['case'] for r in rows]==ORDER)
 for row in rows:
  name=row['case']
  for key in ('inflight','reserved','staging'):
   if key in row and 'baseline' in name:require(row[key]==0)
  if name=='account-slots':require((row['inflight'],row['rejected'],row['reserved'])==(2,2,50_000_000))
  elif name=='global-slots':require((row['inflight'],row['rejected'],row['reserved'])==(16,1,400_000_000))
  elif name in ('account-release-retry','global-release-retry','capacity-release-retry'):
   require(row['status']==201)
  elif name in ('account-rate','source-rate','proxy-source-rate','global-rate'):
   expected={'account-rate':10,'source-rate':200,'proxy-source-rate':200,'global-rate':5000}[name]
   require(row['admitted']==expected and row['rejected']==1)
  elif name=='global-rate-retained':require(row['status']==429 and 0<row['retry']<row['first_retry']<=300)
  elif name=='rate-window-recovered':require(300<=row['seconds']<400 and row['same_actor_source']==row['fresh_actor_source']==400)
  elif '-bytes-' in name:
   expected=413 if row['bytes']==25_000_001 else 201
   require(row['status']==expected and row['bytes'] in (25_000_000,25_000_001,32768))
  elif name=='body-baseline':require(row['new_metadata']==4)
  elif '-commit-' in name:
   require(row['status']==404 and row['new_metadata']==row['reserved']==0)
   require(row['stale_status']==(None if name.endswith('-target') else 401))
  elif name.endswith('-sibling-session'):require(row['status']==201)
  elif name.endswith('-publish-ownership'):require(row['denied']==2 and row['unchanged'] is True)
  elif name.endswith('-download-preview'):
   require(row['status']==row['preview']==200 and row['hash_match'] is True and row['safe_headers'] is True)
  elif name=='dm-private-pair':require(row['denied']==8 and row['peer_status']==200)
  elif name.endswith('-deleted-message'):require(row['download']==row['preview']==404)
  elif name.endswith('-download-only'):require(row['status']==200 and row['preview']==404 and row['safe_headers'] is True)
  elif name in ('hard-archive','readonly-archive'):
   require(row['normal']==row['upload']==404 and row['archive']==(200 if name=='readonly-archive' else 404))
  elif name=='capacity-denied':require(row['status']==507 and row['reserved']==50_000_000 and row['new_metadata']==0)
  elif name in ('idle-timeout','maximum-timeout'):
   require(row['status']==408 and row['code']=='UPLOAD_TIMEOUT' and row['cookie'] is False)
   if name=='idle-timeout':require(59<=row['seconds']<=75 and row['progress_ticks']==0)
   else:require(895<=row['seconds']<=930 and row['progress_ticks']>=50 and row['max_progress_gap']<45)
  elif name=='timer-baseline':require(row['new_metadata']==0)
  elif name=='final-baseline':require(row['metric_series']>0)
  if 'resources' in row:
   value=row['resources'];require(value['rss_bytes']<700*1024**2 and value['fds']<1024
                                 and value['goroutines']<3000 and value['db_connections']<64)
 return rows
