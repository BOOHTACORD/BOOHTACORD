package flowstage

import (
	"context"
	"errors"
	"go.opentelemetry.io/otel"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"go.opentelemetry.io/otel/trace"
	"net/http"
	"testing"
	bindflow "voice-platform/backend/internal/observability/bind_flow"
)

func TestStorageReplayRemainsCommittedWhenNotificationFails(t *testing.T) {
	recorder := tracetest.NewSpanRecorder()
	provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
	old := otel.GetTracerProvider()
	otel.SetTracerProvider(provider)
	t.Cleanup(func() { otel.SetTracerProvider(old) })
	ctx, parent := provider.Tracer("test").Start(context.Background(), "message.send")
	ctx, store := Begin(ctx, "message.store", "dependency")
	Storage(ctx, "replayed")
	End(store, nil)
	Mark(ctx, "dispatch", "failed")
	ctx, dispatch := Begin(ctx, "message.dispatch", "dispatch")
	denied := errors.New("synthetic permission denial")
	End(dispatch, denied, Reject(denied, "permission_denied"))
	parent.End()
	spans := recorder.Ended()
	if len(spans) != 3 {
		t.Fatal(len(spans))
	}
	attrs := map[string]string{}
	for _, a := range spans[0].Attributes() {
		attrs[string(a.Key)] = a.Value.AsString()
	}
	if attrs["app.storage.result"] != "replayed" || attrs["app.flow.outcome"] != "success" {
		t.Fatal(attrs)
	}
	if spans[0].Parent().SpanID() != parent.SpanContext().SpanID() {
		t.Fatal("store detached from user flow")
	}
	attrs = map[string]string{}
	for _, a := range spans[1].Attributes() {
		attrs[string(a.Key)] = a.Value.AsString()
	}
	if attrs["app.flow.outcome"] != "rejected" || attrs["app.flow.reason"] != "permission_denied" {
		t.Fatal(attrs)
	}
	if trace.SpanFromContext(ctx).SpanContext().TraceID() != parent.SpanContext().TraceID() {
		t.Fatal("request context contaminated")
	}
}

func TestRequestStageRetainsOnlySessionBoundClientClaims(t *testing.T) {
	recorder := tracetest.NewSpanRecorder()
	provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
	old := otel.GetTracerProvider()
	otel.SetTracerProvider(provider)
	t.Cleanup(func() { otel.SetTracerProvider(old); _ = provider.Shutdown(context.Background()) })
	ctx, parent := provider.Tracer("test").Start(t.Context(), "request")
	const session = "11111111111111111111111111111111"
	headers := http.Header{"X-Telemetry-Session": {session}, "X-Client-Platform": {"windows"}, "X-Client-Version": {"1.0.61+97"}}
	bound := bindflow.Bind(ctx, headers, session)
	_, request := BeginRequest(bound, "message.send.server", "authorize")
	End(request, nil)
	_, ordinary := Begin(bound, "other.stage", "authorize")
	End(ordinary, nil)
	headers.Set("X-Telemetry-Session", "22222222222222222222222222222222")
	unbound := bindflow.Bind(ctx, headers, session)
	_, unknown := BeginRequest(unbound, "message.send.server", "authorize")
	End(unknown, nil)
	parent.End()
	for index, span := range recorder.Ended()[:3] {
		attrs := map[string]string{}
		for _, a := range span.Attributes() {
			attrs[string(a.Key)] = a.Value.Emit()
		}
		if index == 0 {
			if attrs["client.platform"] != "windows" || attrs["app.client.version"] != "1.0.61+97" {
				t.Fatal("validated context lost request claims")
			}
		} else if attrs["client.platform"] != "" || attrs["app.client.version"] != "" {
			t.Fatal("client claims leaked outside a request stage")
		}
	}
}
