package ingestclienttraces

import (
	"bytes"
	"testing"
	"time"

	common "go.opentelemetry.io/proto/otlp/common/v1"
	trace "go.opentelemetry.io/proto/otlp/trace/v1"
	"google.golang.org/protobuf/proto"
)

func TestRecoveryRelayRetainsBoundedObservationsWithoutSecrets(t *testing.T) {
	now := uint64(time.Now().UnixNano())
	s := &trace.Span{Name: "voice.reconnect", TraceId: bytes.Repeat([]byte{1}, 16), SpanId: bytes.Repeat([]byte{2}, 8), StartTimeUnixNano: now - 1000, EndTimeUnixNano: now}
	str := func(k, v string) *common.KeyValue {
		return &common.KeyValue{Key: k, Value: &common.AnyValue{Value: &common.AnyValue_StringValue{StringValue: v}}}
	}
	num := func(k string, v int64) *common.KeyValue {
		return &common.KeyValue{Key: k, Value: &common.AnyValue{Value: &common.AnyValue_IntValue{IntValue: v}}}
	}
	s.Attributes = []*common.KeyValue{str("app.voice.recovery.event", "success"), str("app.voice.recovery.reason", "none"), num("app.voice.recovery.attempt", 37), num("app.voice.recovery.duration_ms", 901000), num("app.voice.recovery.delay_ms", 0), str("token", "PRIVATE_TOKEN"), str("channel_id", "PRIVATE_CHANNEL")}
	clean, ok := sanitize(traceRequest(s), "web")
	if !ok {
		t.Fatal("recovery telemetry rejected")
	}
	raw, err := proto.Marshal(clean)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(raw, []byte("PRIVATE")) {
		t.Fatal("private data escaped")
	}
	got := clean.ResourceSpans[0].ScopeSpans[0].Spans[0].Attributes
	if len(got) != 6 || got[4].Value.GetIntValue() != 901000 {
		t.Fatalf("long duration lost: %v", got)
	}
}
