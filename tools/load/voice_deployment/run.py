"""Run the five-room voice diagnostic in a disposable local stack."""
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
from tools.load.provision.stack import Stack as ProvisionStack
from tools.load.roster_matrix.source import source_identity
from tools.qa.client_lifecycle.services import local_docker, ports_available, run
from tools.qa.local_features.stack import Stack as PortableStack

from .browser_failure import BrowserFailure
from .browser_run import ORIGIN, run_browser
from .plan import DIAGNOSTIC_PROFILE, FULL_PROFILE, MIN_DIAGNOSTIC_ACTORS, ROOM_COUNT, TOTAL_ACTORS, build_plan



class DiagnosticStack(ProvisionStack, PortableStack):
    """Reuse the guarded dataset and loopback proxy on Windows and Linux."""


def diagnostic(source, actors, with_activity=False, with_reconnect=False):
    source = source.resolve()
    revision, _ = source_identity(source)
    local_docker()
    ports_available((4810, 4812, 4820, 4880, 4881, 4882))
    run('npm', 'run', 'build', cwd=source / 'clients/web',
        env=dict(os.environ, VITE_PUBLIC_ORIGIN=ORIGIN), stdout=subprocess.DEVNULL)
    profile = f'voice-diagnostic-{actors}'
    if with_activity:
        profile += '-activity'
    if with_reconnect:
        profile += '-reconnect'
    report = dict(source_revision=revision, profile=profile, outcome='FAIL')
    with tempfile.TemporaryDirectory(prefix='boohta-voice-diagnostic-') as directory:
        stack = DiagnosticStack(source, Path(directory))
        stage = 'stack-start'
        try:
            stack.start()
            stage = 'seed'
            dataset = provision(stack, secrets.token_hex(32), actors, rooms=ROOM_COUNT)
            topology = FULL_PROFILE if actors == TOTAL_ACTORS else DIAGNOSTIC_PROFILE
            plan = build_plan(dataset['Accounts'], dataset['Voice'], profile=topology)
            stage = 'browser'
            report.update(run_browser(directory, dataset, plan, with_activity, with_reconnect, stack))
            stage = 'source'
            if source_identity(source) != (revision, True):
                raise RuntimeError('source-changed')
            report['outcome'] = 'DIAGNOSTIC_PASS'
        except BrowserFailure as error:
            report.update(failure_stage=str(error), browser_failure=error.detail)
        except (ValueError, RuntimeError, subprocess.SubprocessError) as error:
            message = str(error)
            report['failure_stage'] = message if re.fullmatch('[a-z-]{1,60}', message) else stage
        finally:
            report.update(cleanup(stack))
            if report['cleanup_failures'] or not report['owned_resources_removed']:
                report.update(outcome='FAIL', failure_stage='cleanup')
    report['full_capacity'] = 'NOT_RUN'
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, type=Path)
    parser.add_argument('--with-activity', action='store_true')
    parser.add_argument('--with-reconnect', action='store_true')
    parser.add_argument('--actors', type=int, default=MIN_DIAGNOSTIC_ACTORS,
                        choices=range(MIN_DIAGNOSTIC_ACTORS, TOTAL_ACTORS + 1, ROOM_COUNT))
    args = parser.parse_args()
    report = diagnostic(args.source, args.actors, args.with_activity or args.with_reconnect, args.with_reconnect)
    print(json.dumps(report, sort_keys=True), flush=True)
    return 0 if report['outcome'] == 'DIAGNOSTIC_PASS' else 1


if __name__ == '__main__':
    raise SystemExit(main())
