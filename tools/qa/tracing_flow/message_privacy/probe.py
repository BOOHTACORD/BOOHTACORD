"""Inspect only the disposable message stack. Never echo captured data or identifiers."""
import re
import subprocess
import time

from ..authenticated_kick import TraceStack

PRIVATE_FIELD = re.compile(
    r'\b(?:authorization|cookie|set-cookie)\s*[:=]|\bbearer\s+\S+|'
    r'(?:\{|,)\s*(?:user|account|session|message|direct_message|channel|dm|participant)'
    r'_(?:id|name)\s*=',
    re.IGNORECASE,
)


class MessageStack(TraceStack):
    def start_api(self):
        self.environment['OTEL_EXPORTER_OTLP_METRICS_ENDPOINT'] = (
            f'http://{self.owner}-collector:4318/v1/metrics')
        super().start_api()


def check_output(text, secrets):
    folded = text.casefold()
    if any(secret.casefold() in folded for secret in secrets):
        raise RuntimeError('private-diagnostic-value')
    if PRIVATE_FIELD.search(text):
        raise RuntimeError('private-diagnostic-field')


def metric_ready(text):
    return any(line and not line.startswith(('#', 'target_info{', 'otel_scope_info{'))
               and 'service_name="boohtacord-api"' in line
               for line in text.splitlines())


def inspect_delivery(stack, receipt, markers):
    """Check API stdout/stderr and the Collector scrape without publishing any ports."""
    if not re.fullmatch('qa-client-[0-9a-f]{16}', stack.owner) or stack.api != stack.owner + '-api':
        raise ValueError('unowned-message-stack')
    secrets = (*markers.values(), stack.password, receipt['actor'], receipt['receiver'])
    # The metric reader exports every 15 seconds. Wait for a complete post-delivery period.
    deadline = time.monotonic() + 40
    time.sleep(17)
    while True:
        scrape = subprocess.run(
            ['docker', 'exec', stack.owner + '-db', 'wget', '-qO-', '-T', '4',
             f'http://{stack.owner}-collector:8889/metrics'],
            capture_output=True, timeout=8)
        metrics = scrape.stdout.decode('utf-8', errors='replace')
        check_output(metrics, secrets)
        if not scrape.returncode and metric_ready(metrics):
            break
        if time.monotonic() >= deadline:
            raise RuntimeError('missing-api-metric-sample')
        time.sleep(2)

    logs = subprocess.run(['docker', 'logs', stack.api], capture_output=True, timeout=10)
    if logs.returncode or not (logs.stdout + logs.stderr).strip():
        raise RuntimeError('missing-api-log-sample')
    for stream in (logs.stdout, logs.stderr):
        check_output(stream.decode('utf-8', errors='replace'), secrets)
