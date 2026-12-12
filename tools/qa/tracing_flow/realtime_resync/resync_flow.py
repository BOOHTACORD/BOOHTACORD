"""Check receiver resync after aging one synthetic cursor in the owned fixture."""
import json
import os
import re
import secrets
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.request import ProxyHandler, build_opener
from uuid import UUID

from tools.qa.client_lifecycle.services import LABEL, output
from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import ORIGIN, run_stack
from ..kick_readback import GRAFANA, LocalOnly, sql
from ..realtime_recovery import ROWS, verify_messages
from ..recovery_graph import verify


def expire(stack, sync, child):
    cursor_file = sync / 'cursor'
    deadline = time.monotonic() + 120
    while not cursor_file.is_file():
        if child.poll() is not None:
            return
        if time.monotonic() >= deadline:
            raise RuntimeError('missing-baseline-cursor')
        time.sleep(0.1)
    event, message = [str(UUID(value)) for value in cursor_file.read_text(encoding='ascii').split()]
    name = stack.owner + '-db'
    owner = output('docker', 'inspect', '-f', '{{index .Config.Labels "' + LABEL + '"}}', name)
    if owner != stack.owner or ('container', name) not in stack.resources:
        raise RuntimeError('unowned-test-database')
    affected = sql(stack, f"""WITH aged AS (
        UPDATE realtime_events SET stored_at = clock_timestamp() - interval '8 days'
        WHERE id = '{event}'::uuid AND kind = 'message.created' AND payload->>'message_id' = '{message}'
        RETURNING 1
    ) SELECT count(*) FROM aged""")
    if affected != '1':
        raise RuntimeError('synthetic-cursor-not-found')
    (sync / 'expired').touch(exist_ok=False)


def browser(stack, markers, sync):
    script = Path(__file__).with_suffix('.mjs')
    env = dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1', QA_RESYNC_SYNC=str(sync))
    with tempfile.TemporaryFile() as child_input:
        child_input.write(json.dumps(dict(password=stack.password, markers=markers)).encode('utf-8'))
        child_input.seek(0)
        with subprocess.Popen(['node', str(script)], stdin=child_input, env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding='utf-8') as child:
            try:
                expire(stack, sync, child)
            finally:
                try:
                    stdout, stderr = child.communicate(timeout=150)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.communicate()
                    raise RuntimeError('browser-timeout') from None
    if child.returncode:
        stage = stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser-failure')
    try:
        return json.loads(stdout)
    except ValueError:
        raise RuntimeError('invalid-browser-receipt') from None


def resync_count():
    opener = build_opener(ProxyHandler({}), LocalOnly())
    with opener.open('http://127.0.0.1:4820/metrics', timeout=5) as response:
        raw = response.read(2_000_001)
    if len(raw) > 2_000_000:
        raise RuntimeError('oversized-loopback-metrics')
    pattern = rb'^voice_platform_realtime_reconnect_outcomes_total\{outcome="resync_required"\} (\d+)$'
    values = re.findall(pattern, raw, re.MULTILINE)
    if len(values) > 1:
        raise RuntimeError('duplicate-resync-counter')
    return int(values[0]) if values else 0


def exercise(stack):
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(3)]
    before = resync_count()
    with tempfile.TemporaryDirectory(dir=stack.work) as directory:
        receipt = browser(stack, markers, Path(directory))
    rows = [json.loads(line) for line in sql(stack, ROWS).splitlines()]
    verify_messages(receipt, markers, rows)
    print('Chromium and PostgreSQL: expired cursor forces history reload, three unique rows, live delivery resumes', flush=True)
    if resync_count() != before + 1:
        raise RuntimeError('unexpected-resync-counter')
    print('API metrics: fixed resync_required outcome increased by one', flush=True)
    verify(receipt, markers, stack.password)
    print('Grafana: paired reconnect and completed API handshake, no payload leak', flush=True)


if __name__ == '__main__':
    run_stack(exercise)
