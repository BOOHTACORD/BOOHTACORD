package flowstage

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"go.opentelemetry.io/otel/codes"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
)

func TestTerminalStatusFollowsClassifiedOutcome(t *testing.T) {
	denied := errors.New("synthetic business denial")
	rejections := []Rejection{Reject(denied, "permission_denied")}
	cases := []struct {
		name, outcome, reason string
		err                   error
		code                  codes.Code
	}{
		{"success", "success", "none", nil, codes.Unset},
		{"rejected", "rejected", "permission_denied", fmt.Errorf("wrapped: %w", denied), codes.Unset},
		{"cancelled", "cancelled", "disposed", context.Canceled, codes.Unset},
		{"timeout", "timeout", "deadline", context.DeadlineExceeded, codes.Error},
		{"failure", "failed", "dependency", errors.New("synthetic dependency error"), codes.Error},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			recorder := tracetest.NewSpanRecorder()
			provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
			defer provider.Shutdown(context.Background())
			_, span := provider.Tracer("test").Start(context.Background(), "flow")
			End(span, test.err, rejections...)
			spans := recorder.Ended()
			if len(spans) != 1 {
				t.Fatalf("got %d terminal spans", len(spans))
			}
			terminal := spans[0]
			if terminal.Status().Code != test.code {
				t.Errorf("status = %v, want %v", terminal.Status().Code, test.code)
			}
			if test.code == codes.Error && terminal.Status().Description != "operation_failed" {
				t.Error("operation error must retain its bounded description")
			}
			attrs := map[string]string{}
			for _, attribute := range terminal.Attributes() {
				attrs[string(attribute.Key)] = attribute.Value.AsString()
			}
			if attrs["app.flow.outcome"] != test.outcome || attrs["app.flow.reason"] != test.reason {
				t.Errorf("outcome = %q, reason = %q", attrs["app.flow.outcome"], attrs["app.flow.reason"])
			}
		})
	}
}
