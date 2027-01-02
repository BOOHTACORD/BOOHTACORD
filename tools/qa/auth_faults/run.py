"""Actual auth503/deadline/cancellation acceptance with owned faults and cleanup."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import traceback
from tools.qa.local_features.source_identity import source_identity
from tools.qa.login_privacy.client import Client
from tools.qa.login_privacy.run import sources as login_sources
from .fixture import Stack
from .observe import healthy
from . import capacity, database
from .receipt import validate


def sources(root):
    values = login_sources(root)
    values['deploy/caddy/Caddyfile'] = hashlib.sha256((root/'deploy/caddy/Caddyfile').read_bytes()).hexdigest()
    for relative in ('backend/internal/app/auth_routes/login_boundary.go',
                     'backend/internal/app/auth_routes/login_boundary_test.go', 'backend/internal/app/runtime/routes.go'):
        values[relative] = hashlib.sha256((root/relative).read_bytes()).hexdigest()
    for directory in ('backend/internal/maintenance/admission', 'tools/qa/auth_faults'):
        for path in (root/directory).rglob('*'):
            if path.suffix in ('.go', '.py') and '__pycache__' not in path.parts:
                values[path.relative_to(root).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
    return dict(sorted(values.items()))


def report_location(error):
    # Only emit locations from this controller, never exceptions or request data.
    location = None
    for frame, line in traceback.walk_tb(error.__traceback__):
        path = Path(frame.f_code.co_filename)
        if path.parent == Path(__file__).parent and frame.f_code.co_name != 'require':
            location = (path.name, line)
    if location:
        print('auth-frame=%s:%d' % location, flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default='.out/auth-faults')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[3]
    destination = (root/args.output).resolve()
    if not destination.is_relative_to((root/'.out').resolve()):
        raise ValueError('Report must stay in the ignored output tree')
    destination.mkdir(parents=True, exist_ok=False)
    before, bound = source_identity(root), sources(root)
    report = {'schema_version': 1, 'status': 'FAIL', 'mocks': False, 'synthetic_accounts': True,
              'source_revision': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(),
              'source_identity': before, 'source_files': bound, 'cases': [], 'login_deadline_seconds': 5,
              'owned_resources_removed': False, 'physical_acceptance': 'NOT_RUN'}
    with tempfile.TemporaryDirectory(prefix='qa-auth-faults-', dir=root/'.out') as temporary:
        stack = Stack(root, Path(temporary))
        try:
            print('stage=auth-fixture', flush=True)
            stack.start()
            print('stage=auth-healthy', flush=True)
            client = Client()
            healthy(stack, client, 'healthy-login', report['cases'])
            print('stage=auth-capacity', flush=True)
            capacity.run(stack, client, report['cases'])
            print('stage=auth-capacity-complete', flush=True)
            database.run(stack, client, report['cases'])
            print('stage=auth-receipt', flush=True)
            validate(report['cases'])
            report['status'] = 'PASS'
        except BaseException as error:
            report_location(error)
            report['failure_type'] = type(error).__name__
        finally:
            try:
                stack.close()
                report['owned_resources_removed'] = True
            except BaseException:
                print('stage=auth-cleanup', flush=True)
                report.update(status='FAIL', failure_type='OwnedCleanupFailed')
    report['source_stability'] = 'PASS' if source_identity(root) == before and sources(root) == bound else 'FAIL'
    if report['source_stability'] != 'PASS':
        print('stage=auth-stability', flush=True)
        report['status'] = 'FAIL'
    (destination/'report.json').write_text(json.dumps(report, sort_keys=True, indent=2)+'\n')
    print('Auth faults '+report['status'], flush=True)
    if report['status'] != 'PASS':
        raise SystemExit(1)


if __name__ == '__main__':
    main()
