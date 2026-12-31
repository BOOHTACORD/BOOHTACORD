package screentelemetryrelay

import (
	"testing"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
)

func TestSenderIntervalValidation(t *testing.T) {
	v := validEnvelope()
	zero := measured(0)
	v.Encode.SentFPS = &zero
	if v.Validate() == nil {
		t.Fatal("sent FPS without window")
	}
	ms := uint32(1000)
	v.StatsWindowMS = &ms
	if err := v.Validate(); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []Metric{measured(241), measured(-1), {Value: floatPointer(60), Availability: AvailabilityConfiguredOnly, Provenance: ProvenanceConfigured}} {
		v.Encode.SentFPS = &bad
		if v.Validate() == nil {
			t.Fatal("invalid send rate accepted")
		}
	}
	v.Encode.SentFPS = nil
	for _, ms = range []uint32{0, 10001} {
		if v.Validate() == nil {
			t.Fatal("invalid interval accepted")
		}
	}
}

func TestSenderIntervalDeliveryPerConnection(t *testing.T) {
	hub := eventhub.New(4)
	old := hub.SubscribeAccountWithCapabilities("viewer", eventhub.Event{}, []string{"screen_telemetry_v1"})
	current := hub.SubscribeAccountWithCapabilities("viewer", eventhub.Event{}, []string{"screen_telemetry_v1", "screen_telemetry_intervals_v1"})
	defer old.Close()
	defer current.Close()
	v := validEnvelope()
	ms := uint32(1100)
	rate := measured(32)
	v.StatsWindowMS = &ms
	v.Encode.SentFPS = &rate
	for i := uint64(1); i <= 2; i++ {
		v.Sequence = i
		e := eventhub.Event{Kind: "screen_telemetry.updated", TransientKey: "sample", Payload: map[string]any{"envelope": v, "owner_lease_id": "lease"}}
		hub.PublishToAccountsTransientCoalesced([]string{"viewer"}, e, "sample")
	}
	for sub, extended := range map[*eventhub.Subscription]bool{old: false, current: true} {
		select {
		case e := <-sub.Events():
			got := e.Payload["envelope"].(ScreenTelemetryEnvelopeV1)
			if e.Payload["owner_lease_id"] != "lease" || got.Sequence != 2 || *got.Capture.FPS.Value != 30 || (got.Encode.SentFPS != nil) != extended || (got.StatsWindowMS != nil) != extended {
				t.Fatalf("incorrect envelope for extended=%v", extended)
			}
		default:
			t.Fatal("missing screen telemetry")
		}
	}
}
