"""Only finite state/health fields from ownership-verified disposable services."""
import json
import re
import ssl
import subprocess
import urllib.request

def state(owner,role,command=subprocess.check_output):
    if not re.fullmatch(r'qa-client-[0-9a-f]{16}',owner):raise ValueError('Foreign QA namespace')
    try:
        label=command(['docker','inspect',owner+'-'+role,'--format','{{index .Config.Labels "boohtacord.qa.owner"}}'],text=True,timeout=5).strip()
        if label!=owner:raise ValueError('Foreign QA container')
        value=json.loads(command(['docker','inspect',owner+'-'+role,'--format','{{json .State}}'],text=True,timeout=5))
        status=value.get('Status')
        if status not in ('created','running','paused','restarting','removing','exited','dead'):status='unknown'
        return {'status':status,'oom_killed':value.get('OOMKilled') is True,'exit_code':int(value.get('ExitCode',-1))}
    except (OSError,subprocess.SubprocessError,json.JSONDecodeError):return {'status':'unavailable'}

def collect(owner):
    result={role:state(owner,role) for role in ('api','proxy','db')}
    for name,url in (('api','http://127.0.0.1:4820/api/v1/health'),('tls','https://localhost:4810/api/v1/health')):
        try:
            with urllib.request.urlopen(url,timeout=2,context=ssl._create_unverified_context()) as response:result[name+'_health']=response.status
        except OSError:result[name+'_health']=0
    return result
