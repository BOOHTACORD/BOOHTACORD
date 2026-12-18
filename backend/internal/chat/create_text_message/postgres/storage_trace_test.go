package createtextmessagepostgres

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/codes"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	createtextmessage "voice-platform/backend/internal/chat/create_text_message"
)

func TestStorageTraceDistinguishesUnavailableChannelFromDatabaseFailure(t *testing.T) {
	dependency := errors.New("fixture dependency unavailable")
	for _, test := range []struct {
		name, outcome, reason, storage string
		databaseError, expected        error
		status                         codes.Code
	}{
		{"unavailable", "rejected", "permission_denied", "rejected", pgx.ErrNoRows, createtextmessage.ErrChannelUnavailable, codes.Unset},
		{"dependency", "failed", "dependency", "", dependency, dependency, codes.Error},
	} {
		t.Run(test.name, func(t *testing.T) {
			recorder := tracetest.NewSpanRecorder()
			provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
			old := otel.GetTracerProvider()
			otel.SetTracerProvider(provider)
			t.Cleanup(func() {
				otel.SetTracerProvider(old)
				_ = provider.Shutdown(context.Background())
			})
			repository := New(&fakeDatabase{row: fakeRow{err: test.databaseError}})
			_, err := repository.Create(context.Background(), createtextmessage.Request{})
			if !errors.Is(err, test.expected) {
				t.Fatal("repository error contract changed")
			}
			spans := recorder.Ended()
			if len(spans) != 1 || spans[0].Name() != "message.store" {
				t.Fatal("expected one terminal storage span")
			}
			attrs := map[string]string{}
			for _, attr := range spans[0].Attributes() {
				attrs[string(attr.Key)] = attr.Value.AsString()
			}
			if attrs["app.flow.outcome"] != test.outcome || attrs["app.flow.reason"] != test.reason ||
				attrs["app.storage.result"] != test.storage || spans[0].Status().Code != test.status {
				t.Fatalf("outcome=%q reason=%q storage=%q status=%v", attrs["app.flow.outcome"], attrs["app.flow.reason"], attrs["app.storage.result"], spans[0].Status().Code)
			}
		})
	}
}
