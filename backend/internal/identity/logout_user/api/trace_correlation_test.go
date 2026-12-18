package logoutapi

import (
	"context"
	"crypto/sha256"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"voice-platform/backend/internal/identity/authenticate_session"
	"voice-platform/backend/internal/identity/session"
	correlatesession "voice-platform/backend/internal/observability/correlate_session"
)

func TestLogoutTraceOnlyCorrelatesVerifiedMatchingGuard(t *testing.T) {
	digest := sha256.Sum256([]byte("fixture opaque cookie"))
	principal := authenticatesession.Principal{
		AccountID: "account-a", DisplayName: "fixture-name", SessionDigest: digest,
	}
	for _, test := range []struct {
		name, guard             string
		cookie                  bool
		authError               error
		status                  int
		correlated, clientBound bool
	}{
		{"verified", "account-a", true, nil, 204, true, true},
		{"verified without client binding", "account-a", true, nil, 204, true, false},
		{"mismatch", "account-b", true, nil, 409, false, false},
		{"inactive", "account-a", true, authenticatesession.ErrUnauthenticated, 204, false, false},
		{"unavailable", "account-a", true, errors.New("unavailable"), 500, false, false},
		{"no cookie", "account-a", false, nil, 204, false, false},
		{"legacy", "", true, nil, 204, false, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			recorder := tracetest.NewSpanRecorder()
			provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
			t.Cleanup(func() { _ = provider.Shutdown(context.Background()) })
			ctx, span := provider.Tracer("fixture").Start(context.Background(), "logout")
			request := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil).WithContext(ctx)
			request.Header.Set("X-Account-ID", test.guard)
			request.Header.Set("X-Client-Platform", "web")
			request.Header.Set("X-Client-Version", "1.0.56")
			binding := correlatesession.Attributes(principal.AccountID, digest)[1].Value.AsString()
			if test.correlated && !test.clientBound {
				binding = "wrong-binding"
			}
			request.Header.Set("X-Telemetry-Session", binding)
			if test.cookie {
				request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "fixture opaque cookie"})
			}
			auth := sessionAuthenticatorFunc(func(context.Context, string) (authenticatesession.Principal, error) {
				return principal, test.authError
			})
			response := httptest.NewRecorder()
			NewHandler(logouterFunc(func(context.Context, string) error { return nil }), auth).ServeHTTP(response, request)
			span.End()
			if response.Code != test.status {
				t.Fatalf("status = %d, want %d", response.Code, test.status)
			}
			attributes := map[string]string{}
			for _, attribute := range recorder.Ended()[0].Attributes() {
				attributes[string(attribute.Key)] = attribute.Value.AsString()
			}
			want := map[string]string{}
			if test.correlated {
				for _, attribute := range correlatesession.NamedAttributes(principal.AccountID, digest, principal.DisplayName) {
					want[string(attribute.Key)] = attribute.Value.AsString()
				}
			}
			if test.clientBound {
				want["client.platform"] = "web"
				want["app.client.version"] = "1.0.56"
			}
			if len(attributes) != len(want) {
				t.Fatalf("correlated attribute count = %d, want %d", len(attributes), len(want))
			}
			for key, value := range want {
				if attributes[key] != value {
					t.Fatalf("verified trace attribute %s mismatch", key)
				}
			}
		})
	}
}
