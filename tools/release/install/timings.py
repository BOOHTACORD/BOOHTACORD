"""Validate observed coarse rollout intervals; never infer legacy maintenance time."""
import re
from .continuity.outcome import validate_exits

ORDER = ('rollout_started','maintenance_requested','maintenance_enabled','migration_started','migration_completed',
         'services_started','health_started','health_passed','maintenance_disabled','rollout_completed')
INTERVALS = {'rollout_seconds':('rollout_started','rollout_completed'),
             'maintenance_seconds':('maintenance_enabled','maintenance_disabled'),
             'maintenance_request_to_disable_seconds':('maintenance_requested','maintenance_disabled'),
             'admission_enable_seconds':('maintenance_requested','maintenance_enabled'),
             'migration_seconds':('migration_started','migration_completed'),
             'services_to_health_seconds':('services_started','health_passed'),
             'health_seconds':('health_started','health_passed')}


def parse(raw):
    try:
        if not isinstance(raw,str) or len(raw)>8192: raise ValueError
        if not raw: return {'status':'NOT_AVAILABLE_LEGACY','events':[]}
        rows=raw.splitlines()
        if len(rows)!=len(ORDER): raise ValueError
        events=[]
        for name,line in zip(ORDER,rows):
            match=re.fullmatch(re.escape(name)+r' ([0-9]{1,10})',line)
            if not match: raise ValueError
            events.append({'phase':name,'unix_seconds':int(match[1])})
        values={row['phase']:row['unix_seconds'] for row in events}
        if any(a['unix_seconds']>b['unix_seconds'] for a,b in zip(events,events[1:])): raise ValueError
        durations={name:values[end]-values[start] for name,(start,end) in INTERVALS.items()}
        if durations['rollout_seconds']>3600: raise ValueError
        return {'status':'PASS','resolution_seconds':1,'events':events,'durations':durations}
    except Exception:
        raise ValueError('Observed rollout intervals are incomplete or inconsistent') from None


LIVE_ORDER = ('rollout_started', 'services_started', 'health_started', 'rollout_completed')


def continuous(stamps, voice, http=None):
    if (len(stamps) != 4 or any(type(t) is not int or not 0 <= t < 10**10 for t in stamps)
            or stamps != sorted(stamps) or stamps[-1] - stamps[0] > 3600
            or not isinstance(voice, dict) or set(voice) - {'confirmed_exits'} != {'status', 'samples', 'participants'}
            or type(voice['samples']) is not int or not 3 <= voice['samples'] <= 10000
            or type(voice['participants']) is not int or not 0 <= voice['participants'] <= 10000
            or voice['status'] != ('PASS' if voice['participants'] else 'IDLE')):
        raise ValueError('Invalid continuity receipt')
    if http is not None and (
            not isinstance(http, dict) or set(http) != {'status', 'api_samples', 'web_samples', 'max_ms'}
            or http['status'] != 'PASS' or type(http['max_ms']) is not int or not 0 <= http['max_ms'] <= 16000
            or any(type(http[k]) is not int or not 3 <= http[k] <= 20000 for k in ('api_samples', 'web_samples'))):
        raise ValueError('Invalid HTTP receipt')
    if 'confirmed_exits' in voice:
        validate_exits(voice)
    return {'status': 'PASS', 'resolution_seconds': 1, 'voice': voice,
            **({'http': http} if http is not None else {}),
            'events': [{'phase': name, 'unix_seconds': stamp} for name, stamp in zip(LIVE_ORDER, stamps)],
            'durations': {'rollout_seconds': stamps[3] - stamps[0],
                          'services_to_health_seconds': stamps[3] - stamps[1]}}


def validate(value):
    try:
        if not isinstance(value,dict): raise ValueError
        if value=={'status':'NOT_AVAILABLE_LEGACY','events':[]}: return value
        if 'voice' in value:
            expected = continuous([row['unix_seconds'] for row in value['events']], value['voice'], value.get('http'))
            if (value != expected or type(value['resolution_seconds']) is not int
                    or any(type(v) is not int for v in value['durations'].values())):
                raise ValueError
            return value
        if set(value)!={'status','resolution_seconds','events','durations'} or type(value['resolution_seconds']) is not int:
            raise ValueError
        if (not isinstance(value['events'],list) or len(value['events'])!=len(ORDER)
                or not isinstance(value['durations'],dict) or any(type(v) is not int for v in value['durations'].values())): raise ValueError
        for row in value['events']:
            if not isinstance(row,dict) or set(row)!={'phase','unix_seconds'} or type(row['unix_seconds']) is not int: raise ValueError
        raw=''.join(f'{row["phase"]} {row["unix_seconds"]}\n' for row in value['events'])
        if parse(raw)!=value: raise ValueError
        return value
    except Exception:
        raise ValueError('Published rollout intervals differ from observed events') from None
