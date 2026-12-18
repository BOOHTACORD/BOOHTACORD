"""Capability dashboard and catalog regressions for issue #835 WP0/WP4."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from . import build as catalog_builder
from .labels import otel_labels

JOB = 'job="boohtacord-otel-metrics"'
GATE = ' and on (service_instance_id,service_version) (boohtacord_incident_api_collection_timestamp_seconds{' + JOB + '} >= time() - 60 <= time())'
ACTIVE = 'voice_platform_realtime_capability_connections_active'
TOTAL = 'voice_platform_realtime_capability_connections_total'


def panel(identifier, expr, legend=None):
    target = {'refId': 'A', 'expr': expr}
    if legend:
        target['legendFormat'] = legend
    return {'id': identifier, 'targets': [target]}


def incidents():
    return json.loads((catalog_builder.ROOT / 'docker/observability/dashboards/incidents.json').read_text(encoding='utf-8'))


class CapabilityDashboardTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def write_root(self, dashboards, alerts=''):
        base = self.root / 'docker/observability'
        for name, document in dashboards.items():
            path = base / 'dashboards' / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(document), encoding='utf-8')
        (base / 'alerts.yaml').write_text(alerts, encoding='utf-8')

    def test_capability_label_contract_is_bounded_to_capability(self):
        self.assertEqual(otel_labels(ACTIVE), ['capability'])
        self.assertEqual(otel_labels(TOTAL), ['capability'])

    def test_transport_filtering_strips_only_exact_otlp_job_pins(self):
        exprs = {1: ACTIVE + '{capability="both"}', 2: 'rate(' + TOTAL + '{' + JOB + '}[$__rate_interval])',
                 3: ACTIVE + '{' + JOB + '} or ' + ACTIVE, 4: ACTIVE + '{job!="boohtacord-otel-metrics"}',
                 5: ACTIVE + '{job=~"boohtacord-otel-metrics|other"}', 6: ACTIVE + '{myjob="boohtacord-otel-metrics"}',
                 7: ACTIVE + '{job="myjob"}', 8: ACTIVE + ' and on(instance) up{' + JOB + '}',
                 9: ACTIVE + '{' + JOB + ',capability="both"}', 10: ACTIVE}
        self.write_root({'mixed.json': {'uid': 'mixed', 'panels': [panel(i, exprs[i], 'job=boohtacord-otel-metrics' if i == 10 else None) for i in sorted(exprs)]}})
        hits = lambda ids: [{'path': 'docker/observability/dashboards/mixed.json', 'dashboard_uid': 'mixed', 'panel': i} for i in ids]
        with patch.object(catalog_builder, 'ROOT', self.root):
            for transport in (None, 'OTLP'):
                self.assertEqual(catalog_builder.consumers(ACTIVE, 'Gauge', transport=transport), hits((1, 3, 4, 5, 6, 7, 8, 9, 10)))
                self.assertEqual([item['panel'] for item in catalog_builder.consumers(TOTAL, 'Int64Counter', transport=transport)], [2])
            self.assertEqual(catalog_builder.consumers(ACTIVE, 'Gauge', transport='private-prometheus'), hits((1, 3, 4, 5, 6, 7, 8, 10)))
            self.assertEqual(catalog_builder.consumers(TOTAL, 'Counter', transport='private-prometheus'), [])

    def test_alerts_voice_and_flow_matches_survive_transport_filtering(self):
        panels = [{'id': 26, 'targets': [{'refId': 'A', 'query': 'event:name =~ "app[.]voice[.].*"'}]},
                  {'id': 41, 'targets': [{'refId': 'A', 'query': '.app.flow.name .app.flow.record ${operation:regex}'}]}]
        self.write_root({'traces.json': {'uid': 'boohtacord-traces', 'panels': panels}}, alerts='expr: app.voice.sample > 0\nexpr: ' + ACTIVE + ' > 0\n')
        voice = {'path': 'docker/observability/dashboards/traces.json', 'dashboard_uid': 'boohtacord-traces',
                 'panel': 26, 'scope': 'Only traces with matching user and session; event visibility is sampled.'}
        alert = {'path': 'docker/observability/alerts.yaml', 'kind': 'alert-rule'}
        with patch.object(catalog_builder, 'ROOT', self.root):
            for transport in (None, 'OTLP', 'private-prometheus'):
                self.assertEqual(catalog_builder.consumers('app.voice.sample', 'span/event', transport=transport), [voice, alert])
            self.assertEqual(catalog_builder.consumers('voice.credential.server', 'span/event', True),
                             [{'path': 'docker/observability/dashboards/traces.json', 'dashboard_uid': 'boohtacord-traces', 'panel': 41}])

    def test_actual_panels_are_freshness_gated_rate_correct_and_unknown_when_missing(self):
        panels = {item['id']: item for item in incidents()['panels']}
        for item, metric, unit in ((panels[26], ACTIVE + '{' + JOB + '}', 'short'),
                                   (panels[27], 'rate(' + TOTAL + '{' + JOB + '}[$__rate_interval])', 'ops')):
            self.assertEqual(item['type'], 'timeseries')
            self.assertEqual(item['datasource'], {'type': 'prometheus', 'uid': '${DS_PROMETHEUS}'})
            self.assertEqual(item['targets'], [{'refId': 'A', 'expr': 'sum by (capability) (' + metric + GATE + ')',
                                                'legendFormat': '{{capability}}', 'instant': False}])
            self.assertEqual(item['fieldConfig'], {'defaults': {'unit': unit, 'noValue': 'No data / unobserved', 'custom': {'spanNulls': False}}, 'overrides': []})
            self.assertEqual(item['options'], {'legend': {'displayMode': 'table', 'placement': 'bottom'}})

    def test_new_panels_append_after_25_without_overlap_or_identity_labels(self):
        items = incidents()['panels']
        capability_panels = items[25:27]
        self.assertEqual([item['id'] for item in capability_panels], [26, 27])
        self.assertEqual([item['gridPos'] for item in capability_panels], [{'x': 12, 'y': 84, 'w': 12, 'h': 7}, {'x': 0, 'y': 91, 'w': 12, 'h': 7}])
        boxes = {}
        for item in items:
            grid = item['gridPos']
            box = (grid['x'], grid['y'], grid['x'] + grid['w'], grid['y'] + grid['h'])
            for other, placed in boxes.items():
                self.assertFalse(box[0] < placed[2] and placed[0] < box[2] and box[1] < placed[3] and placed[1] < box[3])
            boxes[item['id']] = box
        for item in capability_panels:
            description = item['description'].lower()
            for word in ('both', 'neither', 'roster_only', 'maintenance_only', 'claimed', 'acl',
                         'user count', 'recovery success', 'stale', 'partial'):
                self.assertIn(word, description)
            for identity in ('user.id', 'session.id', 'trace_id', 'request_id'):
                self.assertNotIn(identity, json.dumps(item).lower())

    def test_committed_catalog_binds_panels_to_otlp_records_only(self):
        catalog = json.loads(catalog_builder.OUT.read_text(encoding='utf-8'))
        records = [row for row in catalog['signals'] if row['source_name'] in (ACTIVE, TOTAL)]
        self.assertEqual(len(records), 4)
        for record in records:
            self.assertEqual(record['attributes_or_labels'], ['capability'], record['source_name'])
            panels = [item['panel'] for item in record['consumers'] if item.get('path') == 'docker/observability/dashboards/incidents.json']
            if record['delivery']['transport'] == 'OTLP':
                self.assertEqual(panels, [26] if record['source_name'] == ACTIVE else [27])
            else:
                self.assertEqual(record['consumers'], [], record['source_name'])
        self.assertEqual({row['type'] for row in records if row['source_name'] == ACTIVE}, {'Int64UpDownCounter', 'Gauge'})
        self.assertEqual({row['type'] for row in records if row['source_name'] == TOTAL}, {'Int64Counter', 'Counter'})


if __name__ == '__main__':
    unittest.main()