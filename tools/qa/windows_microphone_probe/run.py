"""Launch two synthetic Web publishers, optionally with a controlled Windows probe."""
import argparse
import json
import os
import secrets
import subprocess
import tempfile
import time
from pathlib import Path

from tools.load.controller.cleanup import cleanup
from tools.load.provision.dataset import provision
from tools.load.roster_matrix.source import source_identity
from tools.load.voice_deployment.observations import released
from tools.load.voice_deployment.run import DiagnosticStack, ORIGIN
from tools.qa.client_lifecycle.services import local_docker, ports_available, run
from .fixture import create_tones, run_windows, validate_mode


def exercise(stack, work, engine, report):
    data = provision(stack, secrets.token_hex(32), 2, rooms=1)
    room, = data['Voice']
    inputs = dict(work=str(work), accounts=data['Accounts'], room=room,
                  tones=list(map(str, create_tones(work))))
    with subprocess.Popen(['node', str(Path(__file__).with_name('peers.mjs'))],
                          env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
                          stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE) as peers:
        try:
            peers.stdin.write(json.dumps(inputs).encode())
            peers.stdin.close()
            deadline = time.monotonic() + 120
            while not (work / 'ready').exists():
                if peers.poll() is not None or time.monotonic() > deadline:
                    raise RuntimeError('peer-start')
                time.sleep(.25)
            if peers.poll() is not None:
                raise RuntimeError('peer-early-exit')
            if engine:
                windows, build = run_windows(work, stack.password, room, engine)
                report.update(measurements=windows, windows_build=build)
        finally:
            (work / 'stop').touch()
            if peers.wait():
                stage = peers.stderr.read().splitlines()[-1:]
                if stage and stage[0] in (b'peer-join', b'peer-audio', b'peer-leave'):
                    raise RuntimeError(stage[0].decode()) from None
                raise RuntimeError('peer-failed') from None
    for attempt in range(20):
        try:
            return released(stack, 3 if engine else 2)
        except RuntimeError:
            if attempt == 19:
                raise
            time.sleep(.25)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True, help='clean checkout for the isolated Web/API stack')
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('--peers-only', action='store_true')
    modes.add_argument('--controlled-mic', choices=['rnnoise', 'deepfilter'],
                       help='only in an isolated Windows profile with a controlled physical microphone')
    args = parser.parse_args()
    validate_mode('peers-only' if args.peers_only else 'controlled-mic', os.name)
    source = args.source.resolve()
    revision = source_identity(source)
    local_docker()
    ports_available((4810, 4812, 4820, 4880, 4881, 4882))
    run('npm', 'run', 'build', cwd=source / 'clients/web',
        env=dict(os.environ, VITE_PUBLIC_ORIGIN=ORIGIN), stdout=subprocess.DEVNULL)
    with tempfile.TemporaryDirectory(prefix='boohta-microphone-qa-') as name:
        work = Path(name)
        stack = DiagnosticStack(source, work)
        report = dict(outcome='FAIL', source_revision=revision[0], windows_input='NOT_RUN')
        try:
            stack.start()
            report['active_leases_after_leave'] = exercise(stack, work, args.controlled_mic, report)
            if source_identity(source) != revision:
                raise RuntimeError('source-changed')
            report.update(outcome='PEERS_PASS', synthetic_publishers=2)
            if args.controlled_mic:
                report.update(windows_input='PROBE_PASS', engine=args.controlled_mic)
        finally:
            report.update(cleanup(stack))
            if report['cleanup_failures'] or not report['owned_resources_removed']:
                report['outcome'] = 'FAIL'
            print(json.dumps(report, sort_keys=True), flush=True)
        return int(report['outcome'] == 'FAIL')


if __name__ == '__main__':
    raise SystemExit(main())
