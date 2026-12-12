"""Exercise production Web sampling against a disposable store and two clients."""
import json
import os
import re
import secrets
import subprocess
from functools import partial
from pathlib import Path

from tools.qa.client_lifecycle.services import output
from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import ORIGIN, run_stack
from ..kick_readback import GRAFANA, sql
from ..realtime_recovery import ROWS
from ..two_tabs.tabs_flow import verify_rows
from .mixed_graph import readback
from .sampling_flow import SamplingStack, WEB_ENV


def exercise(stack):
    for expected in ('OTEL_TRACES_SAMPLER=parentbased_traceidratio', 'OTEL_TRACES_SAMPLER_ARG=0'):
        expression = '{{range .Config.Env}}{{if eq . "' + expected + '"}}{{println .}}{{end}}{{end}}'
        if output('docker', 'inspect', '-f', expression, stack.api) != expected:
            raise RuntimeError('sampler-configuration-mismatch')
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(32)]
    child = subprocess.run(
        ['node', str(Path(__file__).with_suffix('.mjs'))],
        input=json.dumps(dict(password=stack.password, markers=markers)),
        env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
        capture_output=True, encoding='utf-8', timeout=240,
    )
    if child.returncode:
        stage = child.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser-failure')
    try:
        receipt = json.loads(child.stdout)
    except ValueError:
        raise RuntimeError('invalid-browser-receipt') from None
    pair = [dict(id=item['id'], user=receipt['actor']) for item in receipt['messages']]
    rows = [json.loads(line) for line in sql(stack, ROWS).splitlines()]
    verify_rows(pair, markers[:len(pair)], rows)
    print(f'Chromium and PostgreSQL: {len(pair)} committed messages, one render per participant', flush=True)
    sampled, unsampled = readback(receipt, markers, stack.password)
    print(f'Grafana: {sampled} exact sampled sender/API graphs, {unsampled} unsampled sender IDs absent in two reads', flush=True)


if __name__ == '__main__':
    run_stack(exercise, stack_type=partial(SamplingStack, mode='inherited'),
              web_env=dict(WEB_ENV, VITE_TRACE_SAMPLE_RATIO='0.5'))
