"""flowstage.Begin spans carry the shared Begin/End keys; bare .Start and AddEvent do not."""
import pathlib
import tempfile
import unittest

from tools.observability.signal_catalog.backend_spans import inventory

ROOT = pathlib.Path(__file__).resolve().parents[3]
SHARED_KEYS = ['app.flow.outcome', 'app.flow.reason',
               'app.flow.record', 'app.flow.stage', 'app.provenance', 'app.schema.version']
HELPER = '''package flowstage

import (
    "go.opentelemetry.io/otel/attribute"
    "go.opentelemetry.io/otel/trace"
)

func Begin(ctx context.Context, name, stage string, options ...trace.SpanStartOption) (context.Context, trace.Span) {
    _, span := otel.Tracer("boohtacord/flow").Start(ctx, name, options...)
    span.SetAttributes(attribute.Int("app.schema.version", 1), attribute.String("app.flow.record", "terminal"), attribute.String("app.flow.stage", stage), attribute.String("app.provenance", "server_confirmed"))
    return ctx, span
}

func End(span trace.Span, err error, rejections ...Rejection) {
    outcome, reason := "success", "none"
    if err != nil {
        outcome, reason = "failed", "dependency"
    }
    span.AddEvent("detail", trace.WithAttributes(attribute.String("event.only", reason)))
    span.SetAttributes(
        attribute.String("app.flow.outcome", outcome),
        attribute.String("app.flow.reason", reason),
    )
    span.End()
}

func Storage(ctx context.Context, result string) {
    trace.SpanFromContext(ctx).SetAttributes(attribute.String("app.storage.result", result))
}

func Mark(ctx context.Context, stage, outcome string) {
    trace.SpanFromContext(ctx).AddEvent("app.server.stage", trace.WithAttributes(attribute.String("app.flow.stage", outcome), attribute.String("app.flow.outcome", outcome)))
}
'''
POSITIVE = '''package connectsession

import "go.opentelemetry.io/otel/attribute"

func handshake(ctx context.Context) {
    _, span := flowstage.Begin(ctx, "fixture.flow.ready", "ready", trace.WithSpanKind(trace.SpanKindServer))
    span.SetAttributes(attribute.String("fixture.local.key", "local"))
    flowstage.End(span, nil)
}
'''
NEGATIVE = '''package fixture

import "go.opentelemetry.io/otel/attribute"

func worker(ctx context.Context) {
    _, span := tracer.Start(ctx, "fixture.plain.span")
    span.SetAttributes(attribute.String("fixture.local.key", "local"))
    span.AddEvent("fixture.event")
}
'''


class FlowStageAttributesTest(unittest.TestCase):
    def rows(self, root):
        return inventory(root, lambda *args: {'path': 'stub'}, lambda name, kind: [], lambda kind: {})

    def write(self, root, relative, source):
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(source, encoding='utf-8')

    def test_begin_call_sites_declare_shared_keys_and_keep_local_keys(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            self.write(root, 'backend/internal/observability/flow_stage/span.go', HELPER)
            self.write(root, 'backend/internal/fixture/positive.go', POSITIVE)
            row = next(row for row in self.rows(root) if row['source_name'] == 'fixture.flow.ready')
            self.assertEqual(row['attributes_or_labels'], SHARED_KEYS + ['fixture.local.key'])
            self.assertIn('flow_stage', row['attribute_scope'])
            self.assertNotIn('app.storage.result', row['attributes_or_labels'])

    def test_bare_start_spans_and_add_events_do_not_inherit_shared_keys(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            self.write(root, 'backend/internal/observability/flow_stage/span.go', HELPER)
            self.write(root, 'backend/internal/fixture/negative.go', NEGATIVE)
            rows = {row['source_name']: row for row in self.rows(root)}
            for name in ('fixture.plain.span', 'fixture.event'):
                self.assertEqual(rows[name]['attributes_or_labels'], ['fixture.local.key'])
                self.assertNotIn('flow_stage', rows[name]['attribute_scope'])

    def test_small_roots_without_helpers_stay_local_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            self.write(root, 'backend/internal/fixture/negative.go', NEGATIVE)
            rows = {row['source_name']: row for row in self.rows(root)}
            self.assertEqual(rows['fixture.plain.span']['attributes_or_labels'], ['fixture.local.key'])
            self.assertEqual(rows['fixture.event']['attributes_or_labels'], ['fixture.local.key'])

    def test_repository_ready_span_carries_exactly_the_shared_keys(self):
        rows = self.rows(ROOT)
        ready = next(row for row in rows if row['source_name'] == 'realtime.connect.ready')
        self.assertEqual(ready['attributes_or_labels'], SHARED_KEYS)
        self.assertIn('flow_stage', ready['attribute_scope'])
        self.assertFalse([row for row in rows if row.get('record_kind') == 'event' and 'flow_stage' in row['attribute_scope']])


if __name__ == '__main__':
    unittest.main()