"""Actual browser/API logout, revocation and account-change security matrix."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
from tools.qa.local_features.stack import Stack
from tools.qa.client_lifecycle.destination import fresh_capture_destination
from tools.qa.client_lifecycle.journey.captures import viewport_profile
from .fixture import browser,identity,sources
from .receipt import validate_browser
from .diagnostics import collect

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--width',type=int,choices=(393,1440),default=1440)
    parser.add_argument('--output-root',default='.out/session-isolation')
    args=parser.parse_args()
    root=Path(__file__).resolve().parents[3]
    destination=fresh_capture_destination(root,args.output_root,args.width)
    revision,before=identity(root)
    bound_sources=sources(root)
    report={'schema_version':1,'status':'FAIL','source_revision':revision,
            'source_identity':before,'source_files':bound_sources,'mocks':False,
            'synthetic_accounts':True,'physical_acceptance':'NOT_RUN',
            'owned_resources_removed':False,'width':args.width}
    subprocess.run(['npm','run','build'],cwd=root/'clients/web',check=True,
                   env=dict(os.environ,VITE_PUBLIC_ORIGIN='https://localhost:4810'))
    with tempfile.TemporaryDirectory(prefix='qa-session-isolation-',dir=root/'.out') as temporary:
        work=Path(temporary)
        stack=Stack(root,work)
        try:
            stack.start()
            browser(root,stack,work,destination,viewport_profile(args.width))
            observed=validate_browser(json.loads((destination/'browser.json').read_text()))
            report.update(status='PASS',cases=observed['cases'])
        except BaseException as error:
            report['failure_type']=type(error).__name__
            report['diagnostics']=collect(stack.owner)
        finally:
            try:
                stack.close()
                report['owned_resources_removed']=True
            except BaseException:
                report.update(status='FAIL',failure_type='OwnedCleanupFailed')
    _,after=identity(root)
    report['source_stability']='PASS' if before==after and sources(root)==bound_sources else 'FAIL'
    if report['source_stability']!='PASS':report['status']='FAIL'
    report['screenshots']={path.name:hashlib.sha256(path.read_bytes()).hexdigest()
                           for path in destination.glob('*.png')}
    (destination/'report.json').write_text(json.dumps(report,sort_keys=True,indent=2)+'\n')
    print('Session isolation '+report['status'],flush=True)
    if report['status']!='PASS':raise SystemExit(1)

if __name__=='__main__':main()
