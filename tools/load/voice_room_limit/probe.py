"""Check voice room admission on a loopback-only browser and LiveKit fixture."""
import argparse
import json
import os
import re
import secrets
import subprocess
import tempfile
from pathlib import Path

from tools.load.controller.cleanup import cleanup
from tools.load.provision.dataset import provision
from tools.load.roster_matrix.source import source_identity
from tools.load.voice_deployment.run import DiagnosticStack
from tools.qa.client_lifecycle.services import local_docker, ports_available, run

ORIGIN = 'https://localhost:4810'


def observe(directory, stack):
    fixture = provision(stack, secrets.token_hex(32), 21, rooms=1)
    proc = subprocess.run(
        ['node', str(Path(__file__).with_name('probe.mjs'))],
        input=json.dumps({'accounts': fixture['Accounts'], 'roomId': fixture['Voice'][0]}),
        env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
        capture_output=True, encoding='utf-8', timeout=200, cwd=directory,
    )
    if proc.returncode:
        stage = proc.stderr.strip().splitlines()[-1] if proc.stderr.strip() else ''
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,60}', stage) else 'browser-failure')
    data = json.loads(proc.stdout)
    expected = {
        'OVER_LIMIT_ADMITTED': dict(baseline=20, admissionStatus=201, peak=21),
        'ROOM_LIMIT_RECOVERED': dict(baseline=20, admissionStatus=409, code='VOICE_ROOM_FULL',
                                    afterDenied=20, afterLeave=19, afterRetry=20, recoveryStatus=201),
    }
    outcome = data.get('outcome')
    if outcome not in expected or any(data.get(key) != value for key, value in expected[outcome].items()):
        raise RuntimeError('invalid-boundary-receipt')
    return dict(outcome=outcome, **expected[outcome])


def probe(source):
    source = source.resolve()
    revision, _ = source_identity(source)
    local_docker()
    ports_available((4810, 4812, 4820, 4880, 4881, 4882))
    run('npm', 'run', 'build', cwd=source / 'clients/web',
        env=dict(os.environ, VITE_PUBLIC_ORIGIN=ORIGIN), stdout=subprocess.DEVNULL)
    report = dict(source_revision=revision, profile='voice-room-admission-21',
                  outcome='FAIL')
    with tempfile.TemporaryDirectory(prefix='boohta-room-admission-') as directory:
        stack = DiagnosticStack(source, Path(directory))
        stage = 'stack-start'
        try:
            stack.start()
            stage = 'browser'
            report.update(observe(directory, stack))
            if source_identity(source) != (revision, True):
                raise RuntimeError('source-changed')
        except (ValueError, RuntimeError, subprocess.SubprocessError) as error:
            message = str(error)
            report.update(outcome='FAIL',
                          failure_stage=message if re.fullmatch('[a-z-]{1,60}', message) else stage)
        finally:
            report.update(cleanup(stack))
            if report['cleanup_failures'] or not report['owned_resources_removed']:
                report.update(outcome='FAIL', failure_stage='cleanup')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, type=Path)
    args = parser.parse_args()
    report = probe(args.source)
    print(json.dumps(report, sort_keys=True), flush=True)
    return 0 if report['outcome'] == 'ROOM_LIMIT_RECOVERED' else 1


if __name__ == '__main__':
    raise SystemExit(main())
