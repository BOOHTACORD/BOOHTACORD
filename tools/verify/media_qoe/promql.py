"""Materialize actual dashboard expressions as recording rules for promtool."""
import json
from pathlib import Path
import re
import sys

import yaml

ROOT = Path(__file__).resolve().parents[3]


def main():
    output = Path(sys.argv[1])
    output.mkdir(parents=True, exist_ok=True)
    dashboard = json.loads((ROOT / 'docker/observability/dashboards/media-qoe.json').read_text())
    rules = []
    for panel in dashboard['panels']:
        for target in panel.get('targets', []):
            if 'expr' not in target:
                continue
            expr = re.sub(r'\$\{(?:platform|direction):regex\}', '.*', target['expr'])
            rules.append({'record': f'media_dashboard_panel_{panel["id"]}', 'expr': expr})
    if not rules:
        raise RuntimeError('no media dashboard PromQL expressions')
    (output / 'dashboard-rules.yaml').write_text(yaml.safe_dump({
        'groups': [{'name': 'media-dashboard-source-check', 'rules': rules}]}, sort_keys=False, width=2000))
    tests = [
        {'name': 'empty_source_is_unknown', 'interval': '1m', 'input_series': [],
         'promql_expr_test': [{'expr': r['record'], 'eval_time': '10m', 'exp_samples': []} for r in rules]},
    ]
    # Actual FPS histogram (30 FPS) and stale/legacy guards: no rendered green zero.
    labels = 'platform="desktop_web",direction="sender",source="client_report"'
    buckets = []
    for bound in ('0', '1', '5', '15', '24', '30', '45', '55', '60', '90', '120', '240', '+Inf'):
        values = '0+0x15' if bound != '+Inf' and float(bound) < 30 else '0+30x15'
        buckets.append({'series': 'boohtacord_media_fps_bucket{'+labels+',state="playing",stage="encoded",age_provenance="known",le="'+bound+'"}', 'values': values})
    common = buckets + [
        {'series': 'boohtacord_media_report_received_seconds{'+labels+'}', 'values': '0+60x15'},
        {'series': 'boohtacord_media_sample_age_known{'+labels+'}', 'values': '1+0x15'},
        {'series': 'boohtacord_media_sample_age_at_receipt_seconds{'+labels+'}', 'values': '1+0x15'},
    ]
    for name, age in [('current', '1+0x15'), ('stale', '70+0x15')]:
        tests.append({'name': name+'_actual_stage', 'interval': '1m',
                      'input_series': common + [{'series': 'boohtacord_media_sample_age_seconds{'+labels+'}', 'values': age}],
                      'promql_expr_test': [{'expr': 'media_dashboard_panel_2', 'eval_time': '10m',
                       'exp_samples': [] if name == 'stale' else [{'labels': '{__name__="media_dashboard_panel_2",age_provenance="known",direction="sender",platform="desktop_web",stage="encoded",state="playing"}', 'value': 24.3}]}]})
    tests.append({'name': 'legacy_is_unknown_current_fps', 'interval': '1m',
                  'input_series': [{'series': b['series'].replace('age_provenance="known"', 'age_provenance="legacy"'), 'values': b['values']} for b in buckets],
                  'promql_expr_test': [{'expr': 'media_dashboard_panel_2', 'eval_time': '10m', 'exp_samples': []}]})
    # Panel 27 consumes the emitted seconds histogram. Deterministic positive
    # case: two instances/outcomes with distinct cumulative bucket
    # distributions over the real exported 0.005-5s boundaries; each p95 lands
    # exactly on a bucket boundary so the expectation is float-exact.
    relay_bounds = ('0.005', '0.01', '0.025', '0.05', '0.1', '0.25', '0.5', '1.0', '2.5', '5.0', '+Inf')

    def relay_histogram(instance, outcome, cumulative, start=0):
        series = []
        for bound, count in zip(relay_bounds, cumulative):
            series.append({'series': f'boohtacord_screen_telemetry_relay_duration_seconds_bucket{{service_instance_id="{instance}",outcome="{outcome}",le="{bound}"}}',
                           'values': f'{start}+{count}x30'})
        series.append({'series': f'boohtacord_screen_telemetry_relay_duration_seconds_count{{service_instance_id="{instance}",outcome="{outcome}"}}',
                       'values': f'{start}+{cumulative[-1]}x30'})
        return series

    tests.append({'name': 'screen_relay_duration_positive_two_instances_outcomes', 'interval': '1m',
                  'input_series': relay_histogram('api-a', 'enqueued', (30, 30, 40, 40, 50, 50, 57, 57, 57, 57, 60))
                                  + relay_histogram('api-b', 'no_viewers', (5, 5, 10, 10, 15, 20, 30, 57, 57, 57, 60)),
                  'promql_expr_test': [{'expr': 'media_dashboard_panel_27', 'eval_time': '10m',
                       'exp_samples': [
                           {'labels': '{__name__="media_dashboard_panel_27",outcome="enqueued",service_instance_id="api-a"}', 'value': 0.5},
                           {'labels': '{__name__="media_dashboard_panel_27",outcome="no_viewers",service_instance_id="api-b"}', 'value': 1.0}]}]})
    # A scraped-but-flat histogram carries no operations in the window: the
    # count guard must keep it unknown rather than a fabricated zero.
    tests.append({'name': 'screen_relay_duration_present_without_operations_is_unknown', 'interval': '1m',
                  'input_series': relay_histogram('api-c', 'enqueued', (0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), start=7),
                  'promql_expr_test': [{'expr': 'media_dashboard_panel_27', 'eval_time': '10m', 'exp_samples': []}]})
    preview_series = []
    preview_expected = {29: [], 30: []}
    for version, cumulative, duration in [
        ('old', (30, 30, 40, 40, 50, 50, 57, 57, 57, 57, 60), 0.5),
        ('new', (5, 5, 10, 10, 15, 20, 30, 57, 57, 57, 60), 1.0),
    ]:
        labels = f'job="boohtacord-otel-metrics",service_instance_id="api-a",service_version="{version}",outcome="published"'
        for bound, count in zip(relay_bounds, cumulative):
            preview_series.append({'series': 'boohtacord_screen_preview_capture_duration_seconds_bucket{'+labels+',le="'+bound+'"}', 'values': f'0+{count}x30'})
        for name in ('boohtacord_screen_preview_capture_duration_seconds_count', 'boohtacord_screen_preview_capture_operations_total'):
            preview_series.append({'series': name+'{'+labels+'}', 'values': '0+60x30'})
        for panel, value in ((29, 1.0), (30, duration)):
            preview_expected[panel].append({'labels': f'{{__name__="media_dashboard_panel_{panel}",outcome="published",service_instance_id="api-a",service_version="{version}"}}', 'value': value})
    tests.append({'name': 'preview_capture_separates_api_versions_and_counts_new_revisions', 'interval': '1m',
                  'input_series': preview_series,
                  'promql_expr_test': [{'expr': f'media_dashboard_panel_{panel}', 'eval_time': '10m', 'exp_samples': expected}
                                       for panel, expected in preview_expected.items()]})
    # The actual snapshot panel must never join old counts to another API
    # instance's fresh marker, or mistake a failed or missing snapshot for zero.
    snapshot_series = []
    snapshot_expected = []
    for instance, collector, marker, counts, visible in (
        ('api-live', 'collector-a', '0+60x15', (2, 3, 1), True),
        ('api-zero', 'collector-a', '0+60x15', (0, 0, 0), True),
        ('api-stale', 'collector-a', '100+0x15', (9, 9, 9), False),
        ('api-failed', 'collector-a', '0+0x15', (9, 9, 9), False),
        ('api-missing', 'collector-a', None, (9, 9, 9), False),
        ('api-down', 'collector-b', '0+60x15', (9, 9, 9), False),
    ):
        labels = f'instance="{collector}",job="boohtacord-otel-metrics",service_instance_id="{instance}",service_name="boohtacord-api",service_version="test"'
        snapshot_series.append({'series': 'boohtacord_incident_api_collection_timestamp_seconds{'+labels+'}', 'values': '0+60x15'})
        if marker is not None:
            snapshot_series.append({'series': 'boohtacord_incident_livekit_snapshot_collected_at_seconds{'+labels+'}', 'values': marker})
        for stat, count in zip(('participants', 'streams', 'screen_streams'), counts):
            snapshot_series.append({'series': 'boohtacord_incident_livekit_snapshot{'+labels+',stat="'+stat+'"}', 'values': f'{count}+0x15'})
            if visible:
                snapshot_expected.append({'labels': '{__name__="media_dashboard_panel_19",'+labels+',stat="'+stat+'"}', 'value': count})
    for collector, values in (('collector-a', '1+0x15'), ('collector-b', '0+0x15')):
        snapshot_series.append({'series': f'up{{job="boohtacord-otel-metrics",instance="{collector}"}}', 'values': values})
    tests.append({'name': 'snapshot_marker_is_bound_to_source_and_measured_zero', 'interval': '1m',
                  'input_series': snapshot_series, 'promql_expr_test': [{'expr': 'media_dashboard_panel_19', 'eval_time': '10m', 'exp_samples': snapshot_expected}]})
    (output / 'dashboard.test.yaml').write_text(yaml.safe_dump({
        'rule_files': ['dashboard-rules.yaml'], 'evaluation_interval': '1m', 'tests': tests}, sort_keys=False, width=2000))


if __name__ == '__main__':
    main()
