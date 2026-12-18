"""Remote monitor has no dependency on the application host's Docker networks."""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]
REMOTE_RULE_FILES = {'guild-lifecycle-alerts.yaml', 'media-qoe-alerts.yaml', 'voice-roster-alerts.yaml', 'notification-alerts.yaml'}


class RemoteMonitorTest(unittest.TestCase):
    def test_remote_scrapes_only_existing_private_monitor_services(self):
        config = yaml.safe_load((ROOT / 'docker/observability/prometheus.remote.yaml').read_text())
        self.assertEqual(set(config.get('rule_files', [])), {
            '/etc/prometheus/' + name for name in REMOTE_RULE_FILES})
        jobs = {job['job_name']: job for job in config['scrape_configs']}
        self.assertEqual(set(jobs), {'boohtacord-otel-metrics', 'boohtacord-collector', 'boohtacord-tempo', 'boohtacord-prometheus'})
        targets = [target for job in jobs.values() for group in job['static_configs'] for target in group['targets']]
        self.assertEqual(set(targets), {'collector:8889', 'collector:8888', 'tempo:3200', 'localhost:9090'})
        self.assertEqual(config['global']['scrape_interval'], '15s')
        self.assertFalse(any('livekit' in target or 'api' in target for target in targets))

    def test_remote_rule_metrics_are_exported_over_otlp(self):
        catalog = json.loads((ROOT / 'docs/observability/signal-catalog.json').read_text(encoding='utf-8'))
        exported = set()
        for signal in catalog['signals']:
            if signal['delivery']['transport'] != 'OTLP':
                continue
            name = signal['exported_name']
            exported.add(name)
            if signal['type'].endswith('Histogram'):
                exported.update(name + suffix for suffix in ('_sum', '_count', '_bucket'))
        for name in REMOTE_RULE_FILES:
            groups = yaml.safe_load((ROOT / 'docker/observability' / name).read_text())['groups']
            for group in groups:
                for rule in group['rules']:
                    with self.subTest(alert=rule['alert']):
                        expression = rule['expr']
                        metrics = set(re.findall(r'\b(?:boohtacord|voice_platform)_[a-zA-Z0-9_]+\b', expression))
                        self.assertTrue(metrics)
                        self.assertLessEqual(metrics, exported)
                        collector_health = 'up{job="boohtacord-otel-metrics"}'
                        self.assertNotRegex(expression.replace(collector_health, ''), r'\bup\s*\{')

    def test_application_exporter_privacy_filter_matches_colocated_profile(self):
        remote = yaml.safe_load((ROOT / 'docker/observability/prometheus.remote.yaml').read_text())
        local = yaml.safe_load((ROOT / 'docker/observability/prometheus.yaml').read_text())
        def application(config):
            return next(job for job in config['scrape_configs'] if job['job_name'] == 'boohtacord-otel-metrics')
        self.assertEqual(application(remote), application(local))
        filters = application(remote)['metric_relabel_configs']
        self.assertIn({'source_labels': ['__name__'], 'regex': 'target_info|otel_scope_info', 'action': 'drop'}, filters)

    @unittest.skipUnless(shutil.which('docker'), 'Docker Compose is required for actual merge rendering')
    def test_actual_compose_merge_preserves_pins_bindings_data_and_retention(self):
        # Prior QA tests may leave a host-specific context in the environment.
        # This is a daemonless render, so deliberately exercise an absent one.
        env = dict(os.environ, DOCKER_CONTEXT='boohtacord-missing-render-context-regression')
        result = subprocess.run(['docker', '--context', 'default', 'compose', '-f', 'docker/observability/compose.yaml', '-f', 'docker/observability/compose.remote.yaml', 'config', '--format', 'json'], cwd=ROOT, env=env, text=True, capture_output=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stderr)
        rendered = json.loads(result.stdout)
        services = rendered['services']
        self.assertEqual(set(services), {'collector', 'tempo', 'prometheus'})
        for service, image, port in [('collector', 'otel/opentelemetry-collector:0.161.0', 4318), ('tempo', 'grafana/tempo:2.10.3', 3200), ('prometheus', 'prom/prometheus:v3.11.2', 9090)]:
            config = services[service]
            self.assertEqual(config['image'], image)
            self.assertEqual(config['ports'][0]['host_ip'], '127.0.0.1')
            self.assertEqual(config['ports'][0]['target'], port)
            self.assertEqual(set(config['networks']), {'default'})
        self.assertFalse(any(net.get('external') for net in rendered['networks'].values()))
        mounts = services['prometheus']['volumes']
        self.assertEqual(len(mounts), 2 + len(REMOTE_RULE_FILES))
        binds = {m['target']: m for m in mounts if m['type'] == 'bind'}
        self.assertEqual(set(binds), {'/etc/prometheus/prometheus.yaml'} | {
            '/etc/prometheus/' + name for name in REMOTE_RULE_FILES})
        self.assertTrue(binds['/etc/prometheus/prometheus.yaml']['source'].replace(os.sep, '/').endswith('/prometheus.remote.yaml'))
        for name in REMOTE_RULE_FILES:
            self.assertTrue(binds['/etc/prometheus/' + name]['source'].replace(os.sep, '/').endswith('/' + name))
        self.assertTrue(all(mount['read_only'] for mount in binds.values()))
        self.assertEqual(next(m for m in mounts if m['type'] == 'volume')['source'], 'prometheus-data')
        self.assertIn('--storage.tsdb.retention.time=7d', services['prometheus']['command'])
        self.assertIn('--storage.tsdb.retention.size=2GB', services['prometheus']['command'])
        self.assertEqual(set(rendered['volumes']), {'tempo-data', 'prometheus-data'})


if __name__ == '__main__':
    unittest.main()
