package sessionapi

import (
	"context"
	"crypto/sha256"
	"net/http"
	"net/http/httptest"
	"testing"

	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"voice-platform/backend/internal/identity/authenticate_session"
	"voice-platform/backend/internal/identity/session"
	correlatesession "voice-platform/backend/internal/observability/correlate_session"
)

func TestHTTPClientIdentityIsAttachedOnlyAfterAuthentication(t *testing.T) {
	for _, authenticated := range []bool{false, true} {
		recorder := tracetest.NewSpanRecorder()
		provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
		ctx, span := provider.Tracer("test").Start(t.Context(), "request")
		principal := authenticatesession.Principal{AccountID: "account-1", SessionDigest: sha256.Sum256([]byte("private-token"))}
		binding := correlatesession.Attributes(principal.AccountID, principal.SessionDigest)[1].Value.AsString()
		auth := authenticatorFunc(func(context.Context, string) (authenticatesession.Principal, error) {
			if !authenticated {
				return authenticatesession.Principal{}, authenticatesession.ErrUnauthenticated
			}
			return principal, nil
		})
		r := httptest.NewRequest(http.MethodGet, "/api/v1/test", nil).WithContext(ctx)
		r.AddCookie(&http.Cookie{Name: session.CookieName, Value: "private-token"})
		r.Header.Set("X-Telemetry-Session", binding)
		r.Header.Set("X-Client-Platform", "web")
		r.Header.Set("X-Client-Version", "1.0.61")
		response := httptest.NewRecorder()
		Require(auth)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusNoContent)
		})).ServeHTTP(response, r)
		span.End()
		got := map[string]string{}
		for _, attr := range recorder.Ended()[0].Attributes() {
			got[string(attr.Key)] = attr.Value.AsString()
		}
		if authenticated {
			if response.Code != 204 || got["user.id"] != principal.AccountID || got["session.id"] != binding ||
				got["client.platform"] != "web" || got["app.client.version"] != "1.0.61" {
				t.Fatal("authenticated request lacks bound diagnostic identity")
			}
		} else if response.Code != 401 || len(got) != 0 {
			t.Fatal("failed authentication must not attach client claims")
		}
		_ = provider.Shutdown(t.Context())
	}
}
