"""Rebuild the source-bound catalog; storage proof lives in separate evidence."""
import argparse
import hashlib
import json
from pathlib import Path
import re

from .extract import expand, instruments, prometheus_name, native_unit
from .scenarios import SCENARIOS, scenario
from .labels import private_target, otel_labels
from .backend_spans import inventory as backend_spans, matches_consumer
from .span_inventory import span_inventory
from .consumer_review import classify as classify_consumer
from .delivery import delivery
from .event_consumer import event_consumer

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'docs/observability/signal-catalog.json'


def producer(path, line=1):
    return {'path': path.relative_to(ROOT).as_posix(), 'line': line, 'sha256': hashlib.sha256(path.read_text(encoding='utf-8').encode('utf-8')).hexdigest()}


def panels(items):
    for panel in items:
        yield panel
        yield from panels(panel.get('panels', []))


def consumers(name, kind, flow=False, transport=None):
    found = []
    for path in sorted((ROOT / 'docker/observability/dashboards').glob('*.json')):
        doc = json.loads(path.read_text(encoding='utf-8'))
        for panel in panels(doc.get('panels', [])):
            targets = panel.get('targets', [])
            text = json.dumps([private_target(t, name) for t in targets] if transport == 'private-prometheus' else targets)
            if matches_consumer(name, kind, text) or (
                flow and kind == 'span/event' and doc.get('uid') == 'boohtacord-traces' and panel.get('id') in (41, 42, 43, 48, 50)
                and all(part in text for part in ('.app.flow.name', '.app.flow.record', '${operation:regex}'))):
                found.append({'path': path.relative_to(ROOT).as_posix(), 'dashboard_uid': doc['uid'], 'panel': panel['id']})
            event = event_consumer(name, kind, doc, panel, path.relative_to(ROOT).as_posix())
            if event and event not in found:
                found.append(event)
    for path in sorted((ROOT / 'docker/observability').glob('*alerts.yaml')):
        text = path.read_text(encoding='utf-8')
        if transport == 'private-prometheus':
            text = private_target({'expr': text}, name)['expr']
        if name in text:
            found.append({'path': path.relative_to(ROOT).as_posix(), 'kind': 'alert-rule'})
    return found


def metric_labels(item, path):
    if item['transport'] != 'OTLP':
        return item['labels'], 'declared constructor labels'
    return otel_labels(item['source_name']), 'bounded per-instrument Add/Record/Observe keys; conditional applicability documented inline'


def metric_inventory():
    result = []
    for path in sorted((ROOT / 'backend').rglob('*.go')):
        if path.name.endswith('_test.go'):
            continue
        source = path.read_text(encoding='utf-8')
        for raw in instruments(source):
            for item in expand(raw, source):
                labels, label_scope = metric_labels(item, path)
                name = item['source_name']
                if item['type'] == 'CustomCollector':
                    # ConstMetric value kinds reviewed in pool/rate-limit/storage/SFU collectors.
                    item['type'] = 'Counter' if name.endswith('_total') else 'Gauge'
                exported = name if item['transport'] == 'private-prometheus' else prometheus_name(name, item['type'], item['unit'])
                result.append({'scenario': scenario(name, path.relative_to(ROOT).as_posix()), 'producer': [producer(path, item['line'])],
                    'source_name': name, 'exported_name': exported, 'type': item['type'],
                    'unit': item['unit'] if item['unit'] != '1' else native_unit(name),
                    'declared_unit': item['unit'],
                    'unit_scope': 'Declared SDK unit, or physical suffix semantics when SDK declares dimensionless; translator uses declared unit.',
                    'attributes_or_labels': labels, 'label_scope': label_scope,
                    'buckets': item['buckets'], 'frequency': 'per bounded operation/sample; observable collection every15s or private scrape on demand',
                    'storage': 'private Prometheus when the declared delivery target is configured',
                    'consumers': consumers(exported, item['type'], transport=item['transport']), 'decision': 'keep',
                    'reason': 'Existing bounded operational distribution/state; native and mirrored names are distinct delivery contracts and must not be added together.',
                    'delivery': delivery(item['transport'])})
    unique = {(r['producer'][0]['path'], r['source_name'], r['delivery']['transport']): r for r in result}
    return list(unique.values())


def build():
    signals = metric_inventory() + span_inventory(ROOT, producer, consumers, delivery) + backend_spans(ROOT, producer, consumers, delivery)
    for signal in signals:
        signal['consumer_review'] = classify_consumer(signal)
    return {'schema_version': 1, 'issue': 513,
        'generate': 'python -m tools.observability.signal_catalog.build',
        'boundaries': {'runtime_evidence': 'NOT_RUN in this source inventory; final commit and deployed contract are bound by evidence/observability/issue513-*.json, not a self-referential hash.',
            'sampled_tables_are_not_counters': True,
            'source_fingerprint': 'SHA-256 of UTF-8 text with universal newlines normalized to LF; independent of CRLF checkout and locale. Producer paths and owner lists use deterministic POSIX ordering.',
            'metric_names': 'OTLP names are the pinned Collector Prometheus translation contract; compare actual stored families in runtime evidence. Histogram suffixes are _bucket/_sum/_count.',
            'metrics_identity': 'No user/session/visit/flow/media/trace/request/track IDs, raw URLs or error text in metric labels. Resource label allowlist is separately configured in Collector.',
            'duplicate_sources': 'Private collectors are not OTLP automatically. Do not sum a native series and its mirror or conflate independent installations/replicas.',
            'missing_data': 'Missing/stale/unavailable is never healthy zero. A successful relay response is not stored/queryable Tempo proof.'},
        'scenarios': [{'id': key, 'scenario': title, 'coverage_and_limits': note,
                       'signals': sorted(set(s['source_name'] for s in signals if s['scenario'] == key))}
                      for key, title, note in SCENARIOS],
        'signals': sorted(signals, key=lambda s: (s['type'], s['source_name'], s['producer'][0]['path']))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    document = build()
    if args.check:
        if not OUT.exists() or json.loads(OUT.read_text(encoding='utf-8')) != document:
            raise SystemExit('signal catalog differs from source; regenerate and review')
    else:
        with OUT.open('w', encoding='utf-8', newline='\n') as output:
            output.write(json.dumps(document, indent=2, ensure_ascii=False) + '\n')
    print('signals=' + str(len(document['signals'])) + '; source inventory only; runtime verification is separate')


if __name__ == '__main__':
    main()
