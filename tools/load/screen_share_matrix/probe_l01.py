"""Run L01-L08 with Chromium and a disposable loopback LiveKit SFU."""
import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from tools.audio.livekit_fixture import IMAGE, local_sfu
from tools.load.screen_share_matrix.planner import load_catalog, plan_profile
from tools.qa.client_lifecycle.services import output, ports_available
from tools.qa.local_features.source_identity import source_identity
from tools.qa.realtime_recovery.native.endpoint import validate_endpoint

REPO_ROOT = Path(__file__).resolve().parents[3]
WEB_ROOT = REPO_ROOT / 'clients' / 'web'
CONFIG = WEB_ROOT / 'tests' / 'screen_profile' / 'screen_matrix_l01.playwright.config.ts'
RUN_ROOT = REPO_ROOT / '.out'
SFU_URL = 'ws://127.0.0.1:17880'
TCP_PORTS = [17880, 17881, 4801]
UDP_PORT = 7882


def require_web_deps() -> None:
    if not (WEB_ROOT / 'node_modules' / '@playwright' / 'test').is_dir():
        raise SystemExit('Locked web dependencies are missing; run the locked install in clients/web first')
    if shutil.which('node') is None:
        raise SystemExit('node is required on PATH to run the Playwright CLI')


def require_free_ports() -> None:
    try:
        ports_available(TCP_PORTS)
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
            udp.bind(('127.0.0.1', UDP_PORT))
    except OSError as error:
        raise SystemExit(f'Pinned loopback ports are busy; stop the conflicting local service first ({error})') from None


def require_local_docker() -> None:
    context = os.environ.get('DOCKER_CONTEXT')
    endpoint = os.environ.get('DOCKER_HOST') if not context else None
    if not endpoint:
        context = context or output('docker', 'context', 'show')
        endpoint = output('docker', 'context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}')
    validate_endpoint(endpoint, 'linux')
    validate_endpoint(endpoint, output('docker', 'info', '--format', '{{.OSType}}'))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--profile', choices=['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08'], default='L01', help='matrix profile to compile and run (default L01)')
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--steady-seconds', type=int, default=None, help='opt-in steady local measurement window, integer 10..600')
    modes.add_argument('--profile-phases', action='store_true', help='opt-in single local repetition of the plan warmup/ramp/steady/cooldown windows')
    args = parser.parse_args()
    if args.steady_seconds is not None and not 10 <= args.steady_seconds <= 600:
        parser.error('--steady-seconds must be an integer between 10 and 600')
    if args.profile == 'L08' and not args.profile_phases:
        parser.error('L08 requires --profile-phases')
    plan = plan_profile(load_catalog(), args.profile)
    require_web_deps()
    require_local_docker()
    require_free_ports()
    before = source_identity(REPO_ROOT)
    run_id = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8]
    run_dir = RUN_ROOT / f'screen-matrix-{args.profile.lower()}' / run_id
    run_dir.mkdir(parents=True)
    plan_path = run_dir / 'plan.json'
    plan_path.write_text(json.dumps(plan, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    json_output = run_dir / 'playwright-results.json'
    artifacts = run_dir / 'artifacts'
    env = dict(os.environ)
    for inherited in ('SCREEN_MATRIX_PROFILE', 'SCREEN_MATRIX_STEADY_SECONDS', 'SCREEN_MATRIX_PHASES'):
        env.pop(inherited, None)
    env.update({'SCREEN_MATRIX_PLAN': str(plan_path), 'SCREEN_SHARE_SFU_URL': SFU_URL,
                'PLAYWRIGHT_JSON_OUTPUT_NAME': str(json_output), 'SCREEN_MATRIX_PROFILE': args.profile})
    if args.steady_seconds is not None:
        env['SCREEN_MATRIX_STEADY_SECONDS'] = str(args.steady_seconds)
    if args.profile_phases:
        env['SCREEN_MATRIX_PHASES'] = '1'
    started = time.monotonic()
    with local_sfu():
        result = subprocess.run(
            ['node', 'node_modules/@playwright/test/cli.js', 'test', f'--config={CONFIG}',
             '--reporter=list,json', f'--output={artifacts}'], cwd=WEB_ROOT, env=env)
    after = source_identity(REPO_ROOT)
    exit_code = result.returncode or int(before != after)
    receipt = {
        'profile': args.profile, 'scenario': plan['profile'].get('scenario'), 'rooms': len(plan['rooms']),
        'runId': run_id, 'source': before, 'sourceStable': before == after,
        'sfuImage': IMAGE, 'sfuUrl': SFU_URL, 'steadySeconds': args.steady_seconds,
        'mode': 'profile-phases' if args.profile_phases else 'steady-window' if args.steady_seconds is not None else 'correctness-fast',
        'actors': plan['participants'], 'producers': plan['publishers'], 'directedEdges': len(plan['subscriptions']),
        'planFile': plan_path.name, 'status': 'passed' if exit_code == 0 else 'failed',
        'exitCode': exit_code, 'elapsedSeconds': round(time.monotonic() - started, 1),
        'elapsedIsInformationalOnly': True, 'plannerEvidence': plan['evidence'], 'plannerOutcome': plan['outcome'],
        'conclusion': 'Local protocol correctness only; no capacity, timing, or SLO extrapolation.',
    }
    if args.profile_phases:
        receipt['phases'] = {
            'durationsSeconds': {name: plan['phases_seconds'][name] for name in ('warmup', 'ramp', 'steady', 'cooldown')},
            'repetitionRun': 1,
            'declaredRepeats': plan['repeats'],
            'singleRepetitionOnly': True,
            'traffic': 'local synthetic canvas only; no real device capture or voice',
            'conclusion': 'one local synthetic repetition; declared repeats beyond one, real devices, voice, and SLO outcomes remain unproven',
        }
    (run_dir / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
    return exit_code


if __name__ == '__main__':
    sys.exit(main())
