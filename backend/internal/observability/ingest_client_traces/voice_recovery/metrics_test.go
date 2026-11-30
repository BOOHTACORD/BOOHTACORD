package voicerecovery

import (
	common "go.opentelemetry.io/proto/otlp/common/v1"
	"testing"
)

func TestMetricsReadOnlyBoundedRecoveryObservations(t *testing.T) {
	attrs := []*common.KeyValue{
		stringAttr("app.voice.recovery.event", "retry"), stringAttr("app.voice.recovery.reason", "network"),
		numberAttr("app.voice.recovery.attempt", 5), numberAttr("app.voice.recovery.duration_ms", 901000),
		numberAttr("app.voice.recovery.delay_ms", 24000), stringAttr("channel_id", "private"),
	}
	sample, ok := Extract(attrs, "web")
	if !ok || sample.Event != "retry" || sample.Reason != "network" || sample.Attempt != 5 || sample.DurationMs != 901000 || sample.DelayMs != 24000 {
		t.Fatalf("bad observation: %+v %v", sample, ok)
	}
	attrs[4] = numberAttr("app.voice.recovery.delay_ms", 36001)
	if _, ok := Extract(attrs, "web"); ok {
		t.Fatal("unbounded delay accepted")
	}
}
