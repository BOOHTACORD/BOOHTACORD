"""Drive the owned Chromium controller and record sanitized L09 receipts."""
import json
import queue
import re
import subprocess
import threading
import time

from .endpoints import browser_routes
from .shaping import Shaping

ENTRY = 'tests/screen_profile/l09_browser/run.cjs'
SLOTS = {'publishing-actor': 'sender', 'selected-viewer': 'viewer', 'unaffected': 'control'}
PRIVATE_URL = re.compile(r'wss?://\S+')
JWT = re.compile(r'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+')


def _browser_config(lab, scenario, plan):
    trials = [
        {'direction': window.direction, 'axis': window.impairment.axis,
         'rttMs': window.impairment.rtt_ms, 'bandwidthKbps': window.impairment.bandwidth_kbps,
         'lossPercent': window.impairment.loss_percent, 'jitterMs': window.impairment.jitter_ms,
         'startSeconds': window.start_seconds, 'appliedEndSeconds': window.applied_end_seconds,
         'recoveryEndSeconds': window.recovery_end_seconds}
        for window in scenario.trials
    ]
    return {
        'room': lab.owner, 'hosts': browser_routes(lab), 'sfu': lab.services['sfu'].address,
        'plan': plan, 'schedule': {
            'sender': scenario.sender, 'viewer': scenario.viewer,
            'control': scenario.comparison_other_source or scenario.comparison_same_source,
            'domains': {actor: SLOTS[domain] for actor, domain in scenario.domains},
            'baselineSeconds': scenario.baseline_seconds, 'phases': plan['phases_seconds'], 'trials': trials,
        },
    }


def _send(process, value):
    process.stdin.write(json.dumps(value) + '\n')
    process.stdin.flush()


def _pump(process, stream):
    for line in process.stdout:
        stream.put(line)
    stream.put(None)


def run_browser(lab, scenario, plan, report_path):
    configuration = _browser_config(lab, scenario, plan)
    shaping = Shaping(lab, scenario.trials)
    stream = queue.Queue()
    deadline = time.monotonic() + 1050
    validated = False
    command = ['docker', 'exec', '-i', lab.services['controller'].container, 'node', ENTRY]
    with report_path.open('w', encoding='utf-8') as report, subprocess.Popen(
        command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        text=True, errors='replace', bufsize=1,
    ) as process:
        threading.Thread(target=_pump, args=(process, stream), daemon=True).start()
        try:
            _send(process, configuration)
            while time.monotonic() < deadline:
                try:
                    line = stream.get(timeout=max(1, deadline - time.monotonic()))
                except queue.Empty:
                    raise TimeoutError('L09 browser did not complete before its deadline') from None
                if line is None:
                    if process.wait(timeout=15) or not validated or shaping.index != len(scenario.trials):
                        raise RuntimeError('Browser L09 did not verify every planned trial')
                    return
                safe = PRIVATE_URL.sub('[private signaling endpoint]', JWT.sub('[redacted token]', line))
                try:
                    record = json.loads(safe)
                except ValueError:
                    record = {'browserDiagnostic': safe.strip()}
                if 'transition' in record:
                    _send(process, shaping.transition(record['transition']))
                else:
                    report.write(json.dumps(record) + '\n')
                    report.flush()
                    validated = validated or record.get('outcome') == 'L09_BROWSER_PASS'
            raise TimeoutError('L09 browser exceeded its execution deadline')
        finally:
            try:
                shaping.clear()
            finally:
                if process.poll() is None:
                    process.terminate()
