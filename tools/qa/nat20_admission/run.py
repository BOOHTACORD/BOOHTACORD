"""Real default-policy NAT20 acceptance, bounded churn, windows and cleanup."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import time
from tools.qa.local_features.source_identity import source_identity
from tools.qa.auth_faults.run import sources as auth_sources
from tools.qa.auth_faults import capacity
from tools.qa.auth_faults.observe import healthy
from tools.qa.login_privacy.client import Client as TLSClient
from .fixture import Stack
from .measure import finite
from .receipt import validate
from . import cohorts, sources as source_limits, guards


def sources(root):
    bound = auth_sources(root)
    paths = ['backend/internal/app/auth_routes/nat20_test.go', 'backend/internal/app/runtime/metrics.go',
             'tools/qa/client_lifecycle/stack.py', 'tools/qa/client_lifecycle/services.py', 'backend/Dockerfile']
    for directory in ('backend/internal/security/rate_limit', 'backend/internal/config/runtime',
                      'tools/qa/nat20_admission'):
        paths += [p.relative_to(root).as_posix() for p in (root/directory).rglob('*')
                  if p.suffix in ('.go', '.py') and '__pycache__' not in p.parts]
    for path in paths:
        bound[path] = hashlib.sha256((root/path).read_bytes()).hexdigest()
    return dict(sorted(bound.items()))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default='.out/nat20-admission')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[3]
    destination = (root/args.output).resolve()
    if not destination.is_relative_to((root/'.out').resolve()):
        raise ValueError('Report must stay in the ignored output tree')
    destination.mkdir(parents=True, exist_ok=False)
    before, bound, started = source_identity(root), sources(root), time.monotonic()
    report = dict(schema_version=1, status='FAIL', mocks=False, synthetic_accounts=True,
                  source_revision=subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(),
                  source_identity=before, source_files=bound, cases=[], owned_resources_removed=False,
                  policy=dict(source=32, deployment=200, network_window=300, accounts=8,
                              account_window=30, source_capacity=10000, kdf_capacity=4),
                  physical_acceptance='NOT_RUN', logical_sources='owned trusted edge; not physical router NAT')
    with tempfile.TemporaryDirectory(prefix='qa-nat20-', dir=root/'.out') as temporary:
        stack = Stack(root, Path(temporary))
        try:
            stack.start()
            report['stage'] = 'cohorts'
            first, clients = cohorts.run(stack, report['cases'])
            report['stage'] = 'source-capacity-and-real-windows'
            source_limits.run(stack, report['cases'], first, clients)
            print('stage=nat-network-recovered', flush=True)
            report['stage'] = 'account-guards'
            guards.accounts(stack, report['cases'])
            report['stage'] = 'proxy-guards'
            guards.proxies(stack, report['cases'])
            finite(report['cases'])
            report['stage'] = 'kdf-guards'
            stack.restart()
            client = TLSClient()
            healthy(stack, client, 'healthy-login', report['cases'])
            capacity.run(stack, client, report['cases'])
            validate(report['cases'])
            report.update(status='PASS', stage='complete')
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
    report['elapsed_seconds'] = round(time.monotonic()-started, 3)
    (destination/'report.json').write_text(json.dumps(report, sort_keys=True, indent=2)+'\n')
    print('NAT20 admission '+report['status'], flush=True)
    if report['status'] != 'PASS':
        raise SystemExit(1)


if __name__ == '__main__':
    main()
