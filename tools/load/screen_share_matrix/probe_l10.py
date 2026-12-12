"""Run the native local L10 entrypoint on one owned disposable load stack."""
import argparse
import json
import os
import secrets
import subprocess
import tempfile
import time
import uuid
from pathlib import Path

from tools.ci.native.process import run
from tools.load.provision.dataset import provision
from tools.load.screen_share_matrix.l09_runtime.resources import watch_resources
from tools.load.screen_share_matrix.l10_runtime.stack import Stack
from tools.load.screen_share_matrix.l10_schedule import EXPECTED_PHASES, build_l10_schedule
from tools.load.screen_share_matrix.planner import load_catalog, plan_profile
from tools.qa.client_lifecycle.services import local_docker, local_origin, ports_available
from tools.qa.local_features.source_identity import source_identity
ROOT = Path(__file__).resolve().parents[3]
WEB_ROOT = ROOT / 'clients' / 'web'
PUBLIC_ORIGIN = 'https://localhost:4810'
PORTS = (4810, 4812, 4820, 4880, 4881, 4882)
SCENARIO = Path(__file__).resolve().parent / 'l10_runtime' / 'scenario.mjs'
DIAGNOSTIC_PHASES = {'warmup': 5, 'ramp': 5, 'steady': 30, 'soak': 120, 'cooldown': 5}
DIAGNOSTIC_FAULT_SECONDS = {'single-reconnect': 15, 'preview-endpoint-unavailable': 45}
SOAK_MARGIN_SECONDS, DIAGNOSTIC_TIMEOUT_SECONDS = 1800, 600
SCOPE = 'Local synthetic media only; device and production acceptance pending'

def schedule_payload(schedule, phases, fault_offsets):
    return {'profileId': schedule.profile_id, 'rooms': schedule.room_count,
            'participants': schedule.participants, 'publishers': schedule.publishers,
            'repeats': schedule.repeats, 'phasesSeconds': phases,
            'faultActors': {'reconnectTarget': schedule.actors.reconnect_target,
                            'reconnectPublisher': schedule.actors.reconnect_publisher,
                            'controlActor': schedule.actors.control_actor},
            'faults': [{'kind': fault.kind, 'atSeconds': fault_offsets[fault.kind],
                        'maxEvents': fault.max_events} for fault in schedule.faults],
            'subscriptions': [list(edge) for edge in schedule.subscriptions]}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan', action='store_true', help='validate the catalog and print the numeric schedule')
    parser.add_argument('--diagnostic', action='store_true', help='explicitly short diagnostic run; never a soak receipt')
    args = parser.parse_args()
    plan = plan_profile(load_catalog(), 'L10')
    schedule = build_l10_schedule(plan)
    if args.plan:
        print(json.dumps({'profile': schedule.profile_id, 'rooms': schedule.room_count,
                          'participants': schedule.participants, 'publishers': schedule.publishers,
                          'repeats': schedule.repeats, 'subscriptions': len(schedule.subscriptions),
                          'phasesSeconds': EXPECTED_PHASES, 'totalSeconds': sum(EXPECTED_PHASES.values()),
                          'faults': [{'kind': fault.kind, 'atSeconds': fault.offset_seconds,
                                      'maxEvents': fault.max_events} for fault in schedule.faults],
                          'outcome': 'NOT_RUN', 'scope': SCOPE}, indent=2))
        return 0
    if not SCENARIO.is_file(): raise SystemExit('l10_runtime/scenario.mjs must exist before any L10 service starts')
    before = source_identity(ROOT)
    run_id = uuid.uuid4().hex[:12]
    directory = ROOT / '.out' / 'screen-matrix-l10' / run_id
    directory.mkdir(parents=True)
    (directory / 'plan.json').write_text(json.dumps(plan, indent=2) + '\n', encoding='utf-8')
    diagnostic = args.diagnostic
    executed = DIAGNOSTIC_PHASES if diagnostic else EXPECTED_PHASES
    receipt = {'profile': 'L10', 'runId': run_id, 'mode': 'diagnostic' if diagnostic else 'soak', 'requestedFullSoak': not diagnostic,
               'source': before, 'outcome': 'FAIL', 'scope': SCOPE, 'executedPhaseSeconds': executed, 'cleanupObserved': True}
    try:
        local_docker()
        ports_available(PORTS)
        run('npm', 'run', 'build', cwd=WEB_ROOT, env={**os.environ, 'VITE_PUBLIC_ORIGIN': PUBLIC_ORIGIN})
        with tempfile.TemporaryDirectory(prefix='l10-owned-', dir=ROOT / '.out') as work:
            stack = Stack(ROOT, Path(work))
            try:
                stack.start()
                services = stack.owned_services()
                dataset = provision(stack, secrets.token_hex(32), 20, rooms=1)
                if len(dataset['Voice']) != 1 or len(dataset['Accounts']) != 20: raise RuntimeError('Owned L10 dataset shape mismatch')
                fault_offsets = DIAGNOSTIC_FAULT_SECONDS if diagnostic else {fault.kind: fault.offset_seconds for fault in schedule.faults}
                payload = {'origin': local_origin(stack.environment['PUBLIC_ORIGIN']), 'dataset': dataset,
                           'mode': 'diagnostic' if diagnostic else 'soak', 'plan': plan,
                           'evidenceDirectory': str(directory), 'schedule': schedule_payload(schedule, executed, fault_offsets)}
                timeout = DIAGNOSTIC_TIMEOUT_SECONDS if diagnostic else sum(EXPECTED_PHASES.values()) + SOAK_MARGIN_SECONDS
                resources = directory / 'resources.jsonl'
                try:
                    with watch_resources(stack, resources):
                        child_started = time.monotonic()
                        child = subprocess.run(('node', str(SCENARIO)), input=json.dumps(payload), text=True,
                                               capture_output=True, timeout=timeout, env={**os.environ, 'QA_ORIGIN': PUBLIC_ORIGIN})
                        child_elapsed = receipt['childElapsedSeconds'] = time.monotonic() - child_started
                    receipt['childExitCode'], result = child.returncode, json.loads(child.stdout) if child.returncode == 0 else None
                    verified = (child_elapsed >= sum(executed.values()) and isinstance(result, dict)
                                and result.get('outcome') == 'PASS' and result.get('graphVerified') is True and result.get('rosterEmpty') is True)
                    completed, reported = (result.get('phasesCompleted'), result.get('faults')) if verified else (None, None)
                    receipt['childResultValid'] = (
                        verified and isinstance(completed, dict) and set(completed) == set(executed)
                        and all(type(completed[key]) is int and completed[key] >= executed[key] for key in executed)
                        and isinstance(reported, list) and len(reported) == len(schedule.faults)
                        and all(isinstance(event, dict) and event.get('kind') == fault.kind and type(event.get('events')) is int
                                and 1 <= event['events'] <= fault.max_events for event, fault in zip(reported, schedule.faults, strict=True)))
                except subprocess.TimeoutExpired: receipt['childTimedOut'] = True
                except json.JSONDecodeError: receipt['childResultValid'] = False
                rows = [json.loads(line) for line in resources.read_text(encoding='utf-8').splitlines()]
                receipt['resourceSamples'] = len(rows)
                receipt['resourceSamplingValid'] = len(rows) >= 2 and all(set(row.get('containers', ())) == set(services) for row in rows)
                passed = receipt.get('childExitCode') == 0 and receipt.get('childResultValid') and receipt['resourceSamplingValid']
                receipt['outcome'] = ('SCOPED_DIAGNOSTIC_PASS' if diagnostic else 'LOCAL_SOAK_PASS') if passed else 'FAIL'
            finally:
                try:
                    stack.close()
                    receipt['cleanupObserved'] = not stack.remaining_owned()
                except (subprocess.SubprocessError, OSError) as error:
                    receipt['cleanupObserved'], receipt['cleanupError'] = False, type(error).__name__
    finally:
        after = source_identity(ROOT)
        receipt['sourceStable'] = before == after
        if not receipt['sourceStable'] or not receipt['cleanupObserved']: receipt['outcome'] = 'FAIL'
        (directory / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
    return int(receipt['outcome'] == 'FAIL')
if __name__ == '__main__':
    raise SystemExit(main())