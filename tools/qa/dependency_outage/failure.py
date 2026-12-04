"""Finite failure metadata; never publish an exception message or private log."""
from pathlib import Path
import re
import traceback
from .receipt import ORDER

FILES=frozenset({'run.py','fixture.py','database.py','media.py','media_connect.py','privacy.py','repeat.py','observe.py'})
ERRORS=frozenset({'ValueError','AssertionError','TimeoutError','CalledProcessError','RuntimeError',
    'OwnedCleanupFailed','OSError','ConnectionResetError','ConnectionRefusedError','HTTPError',
    'URLError','FileNotFoundError','PermissionError','TimeoutExpired','PeerOperationFailure'})


def location(error,root):
    directory=(Path(root)/'tools/qa/dependency_outage').resolve()
    found=None
    for frame in traceback.extract_tb(error.__traceback__):
        path=Path(frame.filename).resolve()
        if path.parent==directory and path.name in FILES and path.name!='observe.py':
            found=dict(file=path.name,line=frame.lineno)
    return found


def diagnostic(report,source):
    def require(value):
        if not value: raise ValueError('Dependency failure diagnostic is invalid')
    require(isinstance(report,dict))
    require(re.fullmatch('[0-9a-f]{40}',source) and report.get('source_revision')==source)
    require(report.get('status')=='FAIL')
    stage=report.get('stage','setup');kind=report.get('failure_type')
    require(isinstance(stage,str) and isinstance(kind,str))
    require(stage in {'setup','database','media','fanout','complete'} and kind in ERRORS)
    rows=report.get('cases',[])
    require(isinstance(rows,list) and len(rows)<=len(ORDER))
    names=[r.get('case') if isinstance(r,dict) else None for r in rows]
    require(names==ORDER[:len(names)])
    frame=report.get('failure_frame')
    if frame is not None:
        require(isinstance(frame,dict) and set(frame)=={'file','line'})
        require(isinstance(frame['file'],str) and frame['file'] in FILES)
        require(type(frame['line']) is int and 0<frame['line']<=10000)
    return dict(status='FAIL',source_revision=source,stage=stage,failure_type=kind,
                failure_frame=frame,completed_cases=len(names),last_case=names[-1] if names else None)
