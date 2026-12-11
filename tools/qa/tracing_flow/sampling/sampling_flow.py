"""Verify realtime chat against explicit backend sampling settings."""
import argparse
import json
import secrets
from functools import partial

from tools.qa.client_lifecycle.services import output
from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import TraceStack, run_stack
from ..kick_readback import GRAFANA, sql
from ..realtime_recovery import ROWS, browser_journey, verify_messages
from ..recovery_graph import verify

MODES = {'inherited': 'parentbased_traceidratio', 'off': 'always_off', 'unsampled': 'parentbased_traceidratio'}
WEB_ENV = {'VITE_TRACE_SAMPLE_RATIO': '1', 'VITE_TELEMETRY_ENABLED': 'true'}


class SamplingStack(TraceStack):
    def __init__(self, root, work, mode):
        super().__init__(root, work)
        self.mode = mode

    def container(self, role, image, *args, **options):
        super().container(role, image, *args, **options)
        if role == 'tempo':
            self.environment.update(OTEL_TRACES_SAMPLER=MODES[self.mode], OTEL_TRACES_SAMPLER_ARG='0')


def exercise(stack):
    for expected in ('OTEL_TRACES_SAMPLER=' + MODES[stack.mode], 'OTEL_TRACES_SAMPLER_ARG=0'):
        expression = '{{range .Config.Env}}{{if eq . "' + expected + '"}}{{println .}}{{end}}{{end}}'
        if output('docker', 'inspect', '-f', expression, stack.api) != expected:
            raise RuntimeError('sampler-configuration-mismatch')
    ready(GRAFANA + '/api/health')
    markers = [secrets.token_hex(18) for _ in range(3)]
    receipt = browser_journey(stack, markers, unsampled=stack.mode == 'unsampled')
    verify_messages(receipt, markers, [json.loads(line) for line in sql(stack, ROWS).splitlines()])
    print('Chromium and PostgreSQL: exact replay, live delivery and three committed messages', flush=True)
    if stack.mode == 'inherited':
        duration = verify(receipt, markers, stack.password)
        print(f'Grafana: sampled browser parent retained API spans, recovery {duration} ms', flush=True)
    elif stack.mode == 'off':
        from .readback import observe_client_only

        duration = observe_client_only(receipt, markers, stack.password)
        print(f'Grafana: client-only recovery, API collection disabled, recovery {duration} ms', flush=True)
    else:
        from .readback import observe_unsampled

        observe_unsampled(receipt, stack.password)
        print('Grafana: unsampled recovery absent, sampled HTTP control present', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=MODES)
    args = parser.parse_args()
    if args.mode == 'unsampled':
        WEB_ENV['VITE_TRACE_SAMPLE_RATIO'] = '0'
    run_stack(exercise, stack_type=partial(SamplingStack, mode=args.mode), web_env=WEB_ENV)
