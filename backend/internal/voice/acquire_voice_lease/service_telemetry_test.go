package acquirevoicelease

import (
	"context"
	"crypto/sha256"
	"errors"
	"testing"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/codes"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
)

func TestAdmissionDenialsAreNotDependencyFailures(t *testing.T) {
	cases := []struct {
		name, reason string
		err          error
	}{
		{"active lease", "conflict", ErrActiveLease},
		{"room full", "conflict", ErrVoiceRoomFull},
		{"channel unavailable", "permission_denied", ErrVoiceChannelUnavailable},
		{"voice restricted", "permission_denied", ErrVoiceTimeout},
		{"cancelled intent", "superseded", ErrIntentCancelled},
		{"session unavailable", "revoked", ErrSessionUnavailable},
	}
	recorder := tracetest.NewSpanRecorder()
	provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
	previous := otel.GetTracerProvider()
	otel.SetTracerProvider(provider)
	t.Cleanup(func() {
		otel.SetTracerProvider(previous)
		_ = provider.Shutdown(context.Background())
	})
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			previousCount := len(recorder.Ended())
			_, err := New(&fakeStore{err: test.err}).Acquire(context.Background(), Input{
				ActorID: "test-user", ChannelID: "test-channel", SessionDigest: sha256.Sum256([]byte("test-session")),
				IntentID: "6c4a351c-9464-4aeb-a0ae-1d2c0f1f0204",
			})
			if !errors.Is(err, test.err) {
				t.Fatalf("admission result = %v, want %v", err, test.err)
			}
			spans := recorder.Ended()
			if len(spans) != previousCount+1 {
				t.Fatalf("new terminal spans = %d, want 1", len(spans)-previousCount)
			}
			span := spans[len(spans)-1]
			attrs := map[string]string{}
			for _, attribute := range span.Attributes() {
				attrs[string(attribute.Key)] = attribute.Value.AsString()
			}
			if attrs["app.flow.outcome"] != "rejected" || attrs["app.flow.reason"] != test.reason ||
				span.Status().Code != codes.Unset {
				t.Errorf("outcome = %q, reason = %q, status = %v",
					attrs["app.flow.outcome"], attrs["app.flow.reason"], span.Status().Code)
			}
		})
	}
}
