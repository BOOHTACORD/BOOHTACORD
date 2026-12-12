package tracehttp

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"go.opentelemetry.io/otel/codes"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
)

func TestMiddlewareKeepsHTTPDenialsDistinctFromServerFailure(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		want   codes.Code
	}{
		{"missing cursor", http.StatusNotFound, codes.Unset},
		{"rate limited", http.StatusTooManyRequests, codes.Unset},
		{"dependency outage", http.StatusServiceUnavailable, codes.Error},
	} {
		t.Run(tc.name, func(t *testing.T) {
			recorder := tracetest.NewSpanRecorder()
			provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
			defer provider.Shutdown(t.Context())
			mux := http.NewServeMux()
			mux.HandleFunc("PUT /api/v1/channels/{channelID}/read-cursor", func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(tc.status)
			})
			request := httptest.NewRequest(http.MethodPut, "/api/v1/channels/qa-only/read-cursor", nil)
			Middleware(provider.Tracer("test"), mux, mux).ServeHTTP(httptest.NewRecorder(), request)
			spans := recorder.Ended()
			if len(spans) != 1 || spans[0].Status().Code != tc.want {
				t.Fatalf("expected one span with %v status", tc.want)
			}
		})
	}
}
