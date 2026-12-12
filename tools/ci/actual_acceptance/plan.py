"""Versioned risk selection uses the same Git diff/path rules as component routing."""
from fnmatch import fnmatchcase
import hashlib
import json
from pathlib import Path
from tools.ci.select_changes.selection import valid_path

PROFILES=('lifecycle','next','sfu','ws-session','uploads-access')
PATH=Path(__file__).with_name('plan-v1.json')


def require(value):
    if not value:raise ValueError('Actual acceptance selection or evidence differs')


def document():
    raw=PATH.read_bytes();value=json.loads(raw)
    require(value['schema_version']==1 and value['profiles']==list(PROFILES))
    for row in value['rules']:
        require(row['paths'] and set(row['profiles'])<=set(PROFILES) and set(row['release'])<=set(value['release_gates'])
                and set(row['physical'])<=set(value['physical_gates']))
    return value,hashlib.sha256(raw).hexdigest()


def _explain(value,result,evidence,trigger,absent,digest):
    """Explain every canonical check from the same first-match evidence select already computed."""
    uncertain=result['uncertain']
    if uncertain:
        reason=('conservative: input absent' if absent else
                'conservative: invalid or unmapped path' if isinstance(trigger,str) else
                'conservative: non-string path')
        sources=[{'path':trigger,'pattern':None,'map_sha256':digest}] if isinstance(trigger,str) else []
    fields={'profiles':'profiles','release_required':'release','physical_required':'physical'}
    groups={'profiles':list(PROFILES),'release_required':sorted(set(value['release_gates'])),
            'physical_required':sorted(set(value['physical_gates']))}
    explanation={}
    for key,checks in groups.items():
        entries={}
        for check in checks:
            selected=check in result[key]
            if uncertain:
                entries[check]={'selected':selected,'reason':reason,'sources':list(sources)}
            elif selected:
                records=sorted({(p,pat) for p,pat,row in evidence if check in row[fields[key]]})
                entries[check]={'selected':True,'reason':'matching plan rule',
                                'sources':[{'path':p,'pattern':pat,'map_sha256':digest} for p,pat in records]}
            else:
                entries[check]={'selected':False,'reason':'no matching rule','sources':[]}
        explanation[key]=entries
    return explanation

def select(paths, *, explain=False):
    value,digest=document();chosen=set();release=set();physical=set();uncertain=paths is None
    trigger=None;evidence=[]
    for path in paths or []:
        match=next((row for row in value['rules'] if valid_path(path) and any(fnmatchcase(path,p) for p in row['paths'])),None)
        if match is None:uncertain=True;trigger=path;break
        chosen.update(match['profiles']);release.update(match['release']);physical.update(match['physical'])
        if explain:evidence.append((path,next(p for p in match['paths'] if fnmatchcase(path,p)),match))
    if uncertain:chosen=set(PROFILES);release=set(value['release_gates']);physical=set(value['physical_gates'])
    result={'profiles':[p for p in PROFILES if p in chosen],'release_required':sorted(release),'physical_required':sorted(physical),
            'map_sha256':digest,'map_version':1,'uncertain':uncertain}
    if explain:result['explanation']=_explain(value,result,evidence,trigger,paths is None,digest)
    return result
