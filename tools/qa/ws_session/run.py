"""Actual isolated WS/session admission and dependency failure acceptance."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import time
from tools.qa.local_features.source_identity import source_identity
from .client import Driver
from .fixture import Stack
from .measure import active, finite
from .receipt import validate
from . import quota, faults, roster


def sources(root):
    paths = ['backend/Dockerfile','backend/go.mod','backend/go.sum','deploy/caddy/Caddyfile',
             'contracts/openapi.yaml','contracts/realtime.schema.json',
             'backend/internal/app/chat_routes/realtime_routes.go','backend/internal/app/runtime/routes.go',
             'backend/internal/app/runtime/metrics.go','backend/internal/config/runtime/admission.go',
             'tools/qa/auth_faults/fixture.py','tools/qa/login_privacy/fixture.py',
             'tools/qa/client_lifecycle/stack.py','tools/qa/client_lifecycle/services.py',
             'tools/audio/livekit_fixture.py','clients/web/package.json','clients/web/package-lock.json']
    for directory in ('identity/authenticate_session','identity/session','realtime/connect_session',
                      'realtime/admit_connection','realtime/event_hub','app/voice_realtime',
                      'voice/coordinate_roster','voice/prepare_roster_delivery',
                      'voice/authorize_roster_delivery','voice/list_connected_participants',
                      'media/snapshot_livekit_presence'):
        paths += [p.relative_to(root).as_posix() for p in (root/'backend/internal'/directory).rglob('*.go')
                  if not p.name.endswith('_test.go')]
    paths += [p.relative_to(root).as_posix() for p in (root/'tools/qa/ws_session').rglob('*')
              if p.suffix in ('.go','.py','.mjs') and '__pycache__' not in p.parts]
    return {path:hashlib.sha256((root/path).read_bytes()).hexdigest() for path in sorted(set(paths))}


def main():
    parser = argparse.ArgumentParser();parser.add_argument('--output',default='.out/ws-session')
    args = parser.parse_args();root = Path(__file__).resolve().parents[3]
    destination = (root/args.output).resolve()
    if not destination.is_relative_to((root/'.out').resolve()):
        raise ValueError('Report must stay in ignored output')
    destination.mkdir(parents=True,exist_ok=False)
    before,bound,started = source_identity(root),sources(root),time.monotonic()
    report = dict(schema_version=1,status='FAIL',mocks=False,synthetic_accounts=True,cases=[],
                  source_revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),
                  source_identity=before,source_files=bound,owned_resources_removed=False,
                  physical_acceptance='NOT_RUN',media_capacity_claim=False,
                  policy=dict(deployment=500,account=5,session=2,lookup_seconds=5,revoke_budget_seconds=10))
    with tempfile.TemporaryDirectory(prefix='qa-ws-session-',dir=root/'.out') as temporary:
        stack,driver = Stack(root,Path(temporary)),None
        try:
            stack.start();driver = Driver(root,Path(temporary))
            report['driver_sha256'] = hashlib.sha256(driver.binary.read_bytes()).hexdigest()
            report['stage'] = 'quota';quota.run(stack,driver,report['cases'])
            print('stage=ws-quota-complete',flush=True)
            report['stage'] = 'database-session';faults.run(stack,driver,report['cases'])
            print('stage=ws-session-faults-complete',flush=True)
            report['stage'] = 'sfu-roster';roster.run(root,stack,driver,report['cases'])
            report['cases'].append(dict(case='final-baseline',active=active(),metric_series=finite()))
            validate(report['cases']);report.update(status='PASS',stage='complete')
        except BaseException as error:
            report['failure_type'] = type(error).__name__
        finally:
            clean = True
            for close in ([driver.close] if driver else [])+[stack.close]:
                try:close()
                except BaseException:clean = False
            report['owned_resources_removed'] = clean
            if not clean:report.update(status='FAIL',failure_type='OwnedCleanupFailed')
    report['source_stability'] = 'PASS' if source_identity(root)==before and sources(root)==bound else 'FAIL'
    if report['source_stability']!='PASS':report['status']='FAIL'
    report['elapsed_seconds'] = round(time.monotonic()-started,3)
    (destination/'report.json').write_text(json.dumps(report,sort_keys=True,indent=2)+'\n')
    print('WS/session '+report['status'],flush=True)
    if report['status']!='PASS':raise SystemExit(1)


if __name__=='__main__':main()
