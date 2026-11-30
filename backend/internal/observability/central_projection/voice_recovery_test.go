package centralprojection

import (
	common "go.opentelemetry.io/proto/otlp/common/v1"
	"testing"
	identity "voice-platform/backend/internal/observability/installation"
)

func TestRecoveryProjectionKeepsOnlyBoundedFields(t *testing.T) {
	install, err := identity.New()
	if err != nil {
		t.Fatal(err)
	}
	in := []*common.KeyValue{String("app.voice.recovery.event", "retry"), String("app.voice.recovery.reason", "network"), {Key: "app.voice.recovery.duration_ms", Value: &common.AnyValue{Value: &common.AnyValue_IntValue{IntValue: 901000}}}, String("channel_id", "private")}
	got := attributes(in, install)
	if len(got) != 3 || got[2].Value.GetIntValue() != 901000 {
		t.Fatalf("recovery projection lost or leaked fields: %v", got)
	}
}
