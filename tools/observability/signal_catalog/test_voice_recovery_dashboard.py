"""Issue #835: relayed voice recovery metrics need bounded incident consumers; absence is never zero."""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
NEW_PANEL_IDS = (22, 23, 24, 25)
BOUNDED_LABELS = {'platform', 'event', 'reason', 'le'}
ZERO_FALLBACK = re.compile(r'\bor\s+(?:vector\s*\(\s*0\s*\)|0\b)')
GROUPED = re.compile(r'\bby\s*\(([^)]*)\)')


def load():
    document = json.loads((ROOT / 'docker/observability/dashboards/incidents.json').read_text(encoding='utf-8'))
    grouped = {}
    for panel in document['panels']:
        grouped.setdefault(panel['id'], []).append(panel)
    return document, grouped


class VoiceRecoveryDashboardTest(unittest.TestCase):
    def setUp(self):
        self.dashboard, self.panels = load()

    def one(self, panel_id):
        found = self.panels.get(panel_id, [])
        self.assertEqual(len(found), 1, 'panel %s must exist exactly once' % panel_id)
        return found[0]

    def test_voice_recovery_panels_exist_with_matching_datasource(self):
        for panel_id in NEW_PANEL_IDS:
            panel = self.one(panel_id)
            self.assertEqual(panel['datasource'], {'type': 'prometheus', 'uid': '${DS_PROMETHEUS}'})
            self.assertTrue(all(target.get('expr') for target in panel['targets']))

    def test_voice_recovery_panels_do_not_overlap_the_grid(self):
        def bounds(panel):
            pos = panel['gridPos']
            return pos['x'], pos['y'], pos['x'] + pos['w'], pos['y'] + pos['h']

        for panel_id in NEW_PANEL_IDS:
            left, top, right, bottom = bounds(self.one(panel_id))
            for other in self.dashboard['panels']:
                if other.get('id') == panel_id:
                    continue
                oleft, otop, oright, obottom = bounds(other)
                self.assertFalse(left < oright and oleft < right and top < obottom and otop < bottom,
                                 'panel %s overlaps panel %s' % (panel_id, other.get('id')))

    def test_event_rate_breaks_down_by_platform_event_reason(self):
        panel = self.one(22)
        expr = panel['targets'][0]['expr']
        self.assertIn('sum by (platform,event,reason)', expr)
        self.assertIn('rate(boohtacord_voice_recovery_events_total{job="boohtacord-otel-metrics"}[$__rate_interval])', expr)
        self.assertEqual(panel['fieldConfig']['defaults']['unit'], 'ops')

    def test_duration_p95_is_seconds_and_keeps_le_grouping(self):
        panel = self.one(23)
        expr = panel['targets'][0]['expr']
        self.assertEqual(expr, 'histogram_quantile(0.95, sum by (le,platform,event) (rate(boohtacord_voice_recovery_duration_seconds_bucket{job="boohtacord-otel-metrics",event=~"success|cancel|terminal"}[$__rate_interval])))')
        self.assertEqual(panel['fieldConfig']['defaults']['unit'], 's')
        self.assertEqual(panel['targets'][0]['legendFormat'], '{{platform}} {{event}}')

    def test_attempts_p95_split_by_platform_and_terminal_event(self):
        panel = self.one(24)
        expr = panel['targets'][0]['expr']
        self.assertEqual(expr, 'histogram_quantile(0.95, sum by (le,platform,event) (rate(boohtacord_voice_recovery_attempts_bucket{job="boohtacord-otel-metrics",event=~"success|cancel|terminal"}[$__rate_interval])))')
        self.assertEqual(panel['fieldConfig']['defaults']['unit'], 'short')
        self.assertEqual(panel['targets'][0]['legendFormat'], '{{platform}} {{event}}')
        self.assertIn('p95', panel['title'])
        self.assertIn('attempt', panel['title'])

    def test_backoff_p95_is_retries_only(self):
        panel = self.one(25)
        expr = panel['targets'][0]['expr']
        self.assertIn('histogram_quantile(0.95', expr)
        self.assertIn('sum by(le,platform,reason)', expr)
        self.assertIn('boohtacord_voice_recovery_backoff_seconds_bucket{job="boohtacord-otel-metrics",event="retry"}[$__rate_interval]', expr)
        self.assertEqual(panel['fieldConfig']['defaults']['unit'], 's')

    def test_no_zero_fallback_and_no_unbounded_grouping_labels(self):
        for panel_id in NEW_PANEL_IDS:
            panel = self.one(panel_id)
            self.assertEqual(panel['fieldConfig']['defaults']['noValue'], 'No data / unobserved')
            for expr in [target['expr'] for target in panel['targets']]:
                self.assertIsNone(ZERO_FALLBACK.search(expr), 'misleading zero fallback in panel %s' % panel_id)
                for group in GROUPED.findall(expr):
                    labels = {item.strip() for item in group.split(',')}
                    self.assertTrue(labels <= BOUNDED_LABELS, 'panel %s groups by unbounded labels %s' % (panel_id, sorted(labels)))


if __name__ == '__main__':
    unittest.main()