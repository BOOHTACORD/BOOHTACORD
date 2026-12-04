package ingestclienttraces

import (
	"testing"

	commonpb "go.opentelemetry.io/proto/otlp/common/v1"
)

func TestRealtimeRecoveryDurationHasABoundedIntegerContract(t *testing.T) {
	for _, candidate := range []struct {
		value  int64
		accept bool
	}{{0, true}, {3000, true}, {604800001, false}, {-1, false}} {
		span := flowSpan()
		span.Name = "realtime.reconnect"
		for _, attr := range span.Attributes {
			if attr.Key == "app.flow.name" {
				attr.Value = flowAttr(attr.Key, span.Name).Value
			}
		}
		span.Attributes = append(span.Attributes, &commonpb.KeyValue{Key: "app.realtime.recovery.duration_ms", Value: &commonpb.AnyValue{Value: &commonpb.AnyValue_IntValue{IntValue: candidate.value}}})
		_, receipt := sanitizeBatch(flowBatch(span), "web", "11111111111111111111111111111111", "verified")
		if receipt.Fatal || (receipt.Accepted == 1) != candidate.accept {
			t.Errorf("duration=%d: %+v", candidate.value, receipt)
		}
	}
}

func TestUnknownOptionalAttributeDoesNotRejectAnExistingFlow(t *testing.T) {
	span := flowSpan()
	span.Attributes = append(span.Attributes, &commonpb.KeyValue{Key: "app.realtime.future_duration", Value: &commonpb.AnyValue{Value: &commonpb.AnyValue_IntValue{IntValue: 1}}})
	result, receipt := sanitizeBatch(flowBatch(span), "web", "11111111111111111111111111111111", "verified")
	if receipt.Fatal || receipt.Accepted != 1 || spanField(result.ResourceSpans[0].ScopeSpans[0].Spans[0], "app.realtime.future_duration") != nil {
		t.Fatalf("unknown optional attribute should be stripped: %+v", receipt)
	}
}
