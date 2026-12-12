"""Run a real authenticated voice removal on an owned disposable stack."""
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

from tools.qa.client_lifecycle.services import (
    local_docker, local_origin, output, ports_available, read_only_directory_mount as mount, run,
)
from tools.qa.client_lifecycle.stack import ready
from tools.qa.local_features.stack import Stack
from .kick_readback import GRAFANA, sql, verify

ROOT = Path(__file__).resolve().parents[3]
ORIGIN = local_origin('https://localhost:4810')
IMAGE = 'grafana/grafana:13.3.0@sha256:488984b716c0862639f91a698adbe2862677a5a07bad42da5f03f3030883b205'


class TraceStack(Stack):
    def container(self, role, image, *args, **opts):
        if role == 'tempo':
            args = ('--network-alias', 'tempo', *args)
        super().container(role, image, *args, **opts)
        if role != 'tempo':
            return
        config = self.work / 'collector'
        config.mkdir()
        (config / 'collector.yaml').write_bytes((ROOT / 'docker/observability/collector.yaml').read_bytes())
        self.container('collector', 'otel/opentelemetry-collector:0.161.0',
                       *mount(config, '/qa-otel'), command=('--config=/qa-otel/collector.yaml',))
        self.environment.update(
            OTEL_TRACES_SAMPLER='always_on', APP_VERSION=output('git', 'rev-parse', 'HEAD'),
            OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=f'http://{self.owner}-collector:4318/v1/traces')
        sources = self.work / 'datasources'
        sources.mkdir()
        (sources / 'qa.yaml').write_bytes(Path(__file__).with_name('grafana-datasources.qa.yaml').read_bytes())
        self.container('grafana', IMAGE, '--publish', '127.0.0.1:24300:3000',
                       '-e', 'GF_AUTH_ANONYMOUS_ENABLED=true', '-e', 'GF_AUTH_ANONYMOUS_ORG_ROLE=Viewer',
                       '-e', 'GF_ANALYTICS_REPORTING_ENABLED=false', '-e', 'GF_ANALYTICS_CHECK_FOR_UPDATES=false',
                       *mount(sources, '/etc/grafana/provisioning/datasources'))

    def seed_admin_members(self):
        super().seed_admin_members()
        result = sql(self, """UPDATE users SET password_hash=(SELECT password_hash FROM users
                     WHERE login='qa_admin') WHERE login='qa_member_01' AND role='MEMBER'""")
        if result != 'UPDATE 1':
            raise RuntimeError('member seed failed')


def exercise(stack):
    ready(GRAFANA + '/api/health')
    script = Path(__file__).with_suffix('.mjs')
    proc = subprocess.run(['node', str(script)], env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
                          input=json.dumps({'password': stack.password}), capture_output=True,
                          encoding='utf-8', timeout=170)
    if proc.returncode:
        stage = proc.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser failed')
    print('Chromium: member denied, admin removed one participant, relay accepted', flush=True)
    verify(stack, json.loads(proc.stdout))
    print('Grafana: client, HTTP, command, audit, outbox and worker matched', flush=True)


def run_stack(journey, *, stack_type=TraceStack, web_env=None):
    local_docker()
    ports_available((4810, 4812, 4820, 4880, 4881, 4882, 24300))
    run('npm', 'run', 'build', cwd=ROOT / 'clients/web', env={**os.environ, **(web_env or {}), 'VITE_PUBLIC_ORIGIN': ORIGIN},
        stdout=subprocess.DEVNULL)
    (ROOT / '.out').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT / '.out') as directory:
        stack = stack_type(ROOT, Path(directory))
        try:
            stack.start()
            journey(stack)
        finally:
            stack.close()
            print('Owned stack closed', flush=True)


def main():
    run_stack(exercise)


if __name__ == '__main__':
    main()
