package tracehttp

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
)

func TestVoiceDeafenHTTPEventsSeparateAcceptanceFromRejectionAndFailure(t *testing.T) {
	for _, tc := range []struct {
		status int
		want   string
	}{
		{http.StatusNoContent, "app.voice.deafen.updated"},
		{http.StatusNotFound, "app.voice.deafen.updated.rejected"},
		{http.StatusServiceUnavailable, "app.voice.deafen.updated.failed"},
	} {
		recorder := tracetest.NewSpanRecorder()
		provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
		mux := http.NewServeMux()
		mux.HandleFunc("PUT /api/v1/voice/leases/{leaseID}/deafen/v1", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(tc.status) })
		request := httptest.NewRequest(http.MethodPut, "/api/v1/voice/leases/private-lease/deafen/v1", strings.NewReader(`{"deafened":true}`))
		Middleware(provider.Tracer("qa"), mux, mux).ServeHTTP(httptest.NewRecorder(), request)
		spans := recorder.Ended()
		if len(spans) != 1 || len(spans[0].Events()) != 1 || spans[0].Events()[0].Name != tc.want || len(spans[0].Events()[0].Attributes) != 0 {
			t.Fatalf("status %d did not produce the fixed private event", tc.status)
		}
		_ = provider.Shutdown(t.Context())
	}
}
