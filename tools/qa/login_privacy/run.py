"""Fresh, source-bound isolated login privacy acceptance; failure is never waived."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
from tools.qa.local_features.source_identity import source_identity
from .fixture import Stack
from .scenario import run
from .receipt import validate


def sources(root):
    paths = ['backend/internal/config/runtime/admission.go', 'backend/internal/app/auth_routes/register.go',
             'backend/internal/app/auth_routes/login_limits.go']
    for directory in ('backend/internal/identity/login_user', 'backend/internal/identity/password',
                      'backend/internal/identity/admit_login', 'backend/internal/identity/track_login_failures',
                      'tools/qa/login_privacy'):
        paths += [path.relative_to(root).as_posix() for path in (root/directory).rglob('*')
                  if path.suffix in ('.go', '.py') and '__pycache__' not in path.parts]
    return {path: hashlib.sha256((root/path).read_bytes()).hexdigest() for path in sorted(paths)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default='.out/login-privacy')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[3]
    destination = (root/args.output).resolve()
    if not destination.is_relative_to((root/'.out').resolve()):
        raise ValueError('Report must stay in the ignored output tree')
    destination.mkdir(parents=True, exist_ok=False)
    before = source_identity(root)
    bound = sources(root)
    report = {'schema_version': 1, 'status': 'FAIL', 'mocks': False, 'synthetic_accounts': True,
              'source_revision': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(),
              'source_identity': before, 'source_files': bound, 'cases': [],
              'owned_resources_removed': False, 'physical_acceptance': 'NOT_RUN',
              'production_budgets': {'login_limit': 8, 'window_seconds': 30}}
    with tempfile.TemporaryDirectory(prefix='qa-login-privacy-', dir=root/'.out') as directory:
        stack = Stack(root, Path(directory))
        try:
            stack.start()
            run(stack, report['cases'])
            validate(report['cases'])
            report['status'] = 'PASS'
        except BaseException as error:
            report['failure_type'] = type(error).__name__
        finally:
            try:
                stack.close()
                report['owned_resources_removed'] = True
            except BaseException:
                report.update(status='FAIL', failure_type='OwnedCleanupFailed')
    report['source_stability'] = 'PASS' if source_identity(root) == before and sources(root) == bound else 'FAIL'
    if report['source_stability'] != 'PASS':
        report['status'] = 'FAIL'
    (destination/'report.json').write_text(json.dumps(report, sort_keys=True, indent=2)+'\n')
    print('Login privacy '+report['status'], flush=True)
    if report['status'] != 'PASS':
        raise SystemExit(1)


if __name__ == '__main__':
    main()
