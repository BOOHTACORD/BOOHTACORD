package voicerecovery

import (
	"testing"

	common "go.opentelemetry.io/proto/otlp/common/v1"
)

func stringAttr(key, value string) *common.KeyValue {
	return &common.KeyValue{Key: key, Value: &common.AnyValue{Value: &common.AnyValue_StringValue{StringValue: value}}}
}
func numberAttr(key string, value int64) *common.KeyValue {
	return &common.KeyValue{Key: key, Value: &common.AnyValue{Value: &common.AnyValue_IntValue{IntValue: value}}}
}

func TestCleanBoundsRecoveryFieldsAndDropsPrivateData(t *testing.T) {
	attrs := []*common.KeyValue{
		stringAttr("app.voice.recovery.event", "success"), stringAttr("app.voice.recovery.reason", "none"),
		numberAttr("app.voice.recovery.attempt", 42), numberAttr("app.voice.recovery.duration_ms", 901000),
		numberAttr("app.voice.recovery.delay_ms", 800),
		stringAttr("channel_id", "private"), stringAttr("token", "private"),
	}
	got := Clean(attrs, "web")
	if len(got) != 6 {
		t.Fatalf("expected only platform and five safe fields, got %v", got)
	}
	for _, attr := range got {
		if attr.Value.GetStringValue() == "private" {
			t.Fatal("private data escaped")
		}
	}
	attrs[0] = stringAttr("app.voice.recovery.event", "attacker-value")
	if len(Clean(attrs, "web")) != 1 {
		t.Fatal("invalid event was retained")
	}
	attrs[0] = stringAttr("app.voice.recovery.event", "success")
	attrs[3] = numberAttr("app.voice.recovery.duration_ms", 604800001)
	if len(Clean(attrs, "web")) != 1 {
		t.Fatal("unbounded duration was retained")
	}
}
