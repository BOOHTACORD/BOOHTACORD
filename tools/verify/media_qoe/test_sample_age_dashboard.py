"""Sample age at receipt p95 must stay a stale-inclusive window distribution, not a freshness-masked gauge."""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]

FRESHNESS_GAUGES = (
    'boohtacord_media_sample_age_seconds',
    'boohtacord_media_sample_age_known',
    'boohtacord_media_sample_age_at_receipt_seconds',
    'boohtacord_media_report_received_seconds',
)
BOUNDED_LABELS = {'le', 'platform', 'direction', 'source', 'state'}


class SampleAgeDashboardTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dashboard = json.loads((ROOT / 'docker/observability/dashboards/media-qoe.json').read_text(encoding='utf-8'))
        cls.panel = next(p for p in cls.dashboard['panels'] if p['id'] == 28)
        cls.expr = cls.panel['targets'][0]['expr']

    def test_panel_is_the_appended_receipt_age_consumer(self):
        ids = [p['id'] for p in self.dashboard['panels']]
        self.assertLess(ids.index(27), ids.index(28))
        self.assertEqual(self.panel['type'], 'timeseries')
        self.assertEqual(self.panel['gridPos'], {'x': 0, 'y': 160, 'w': 24, 'h': 6})
        self.assertEqual(self.panel['datasource'], {'type': 'prometheus', 'uid': 'boohtacord_metrics'})

    def test_query_filters_receipt_age_histogram_to_scraped_job_and_dashboard_variables(self):
        self.assertEqual(self.expr.count('boohtacord_media_sample_age_milliseconds_bucket'), 1)
        self.assertEqual(self.expr.count('job="boohtacord-otel-metrics"'), 2)
        for selector in ('platform=~"${platform:regex}"', 'direction=~"${direction:regex}"'):
            self.assertEqual(self.expr.count(selector), 2, selector)

    def test_quantile_rates_then_sums_on_bounded_labels_only(self):
        self.assertIn('histogram_quantile(0.95, sum by(le,platform,direction,source,state) (rate(', self.expr)
        self.assertIn('[5m]', self.expr)
        groups = re.findall(r'\bby\(([^)]*)\)', self.expr)
        self.assertTrue(groups)
        for group in groups:
            self.assertTrue(set(group.split(',')) <= BOUNDED_LABELS, group)
        legend = re.findall(r'\{\{(\w+)\}\}', self.panel['targets'][0]['legendFormat'])
        self.assertTrue(set(legend) <= BOUNDED_LABELS, legend)

    def test_positive_matching_count_guard_keeps_empty_groups_unknown(self):
        self.assertIn('and on(platform,direction,source,state)', self.expr)
        self.assertIn('sum by(platform,direction,source,state) (rate(boohtacord_media_sample_age_milliseconds_count', self.expr)
        self.assertIn(') > 0)', self.expr)
        self.assertNotIn('or vector(0)', self.expr)
        self.assertNotIn(' or ', self.expr)

    def test_stale_observations_are_not_masked_by_latest_freshness_gauges(self):
        for gauge in FRESHNESS_GAUGES:
            self.assertNotIn(gauge, self.expr, gauge)
        self.assertNotIn('time()', self.expr)

    def test_units_and_description_explain_bounds_and_missing_data(self):
        defaults = self.panel['fieldConfig']['defaults']
        self.assertEqual(defaults['unit'], 'ms')
        self.assertEqual(defaults['min'], 0)
        self.assertEqual(defaults['noValue'], 'Unknown / no measurement')
        for phrase in ('15000', 'milliseconds', 'missing', 'legacy', 'bucket estimate',
                       'not an exact percentile', '5m', 'freshness', 'playback',
                       'Unknown / no measurement'):
            self.assertIn(phrase, self.panel['description'], phrase)

    def test_span_nulls_are_explicitly_disabled(self):
        self.assertIs(self.panel['fieldConfig']['defaults']['custom']['spanNulls'], False)


if __name__ == '__main__':
    unittest.main()