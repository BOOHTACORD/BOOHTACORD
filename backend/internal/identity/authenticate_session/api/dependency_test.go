package sessionapi

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	auth "voice-platform/backend/internal/identity/authenticate_session"
)

type failedSessionStore struct{}

func (failedSessionStore) FindActive(context.Context, [sha256.Size]byte) (auth.Principal, error) {
	return auth.Principal{}, errors.New("synthetic-database-secret")
}
func TestActualSessionDependencyFailureIsRetryable(t *testing.T) {
	r := httptest.NewRequest("GET", "/api/v1/me", nil)
	r.AddCookie(&http.Cookie{Name: "vp_session", Value: base64.RawURLEncoding.EncodeToString(make([]byte, 32))})
	recorder := httptest.NewRecorder()
	called := false
	Require(auth.New(failedSessionStore{}))(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { called = true })).ServeHTTP(recorder, r)
	if called || recorder.Code != 503 || recorder.Header().Get("Retry-After") != "1" || recorder.Header().Get("Cache-Control") != "no-store" || recorder.Header().Get("Set-Cookie") != "" || !strings.Contains(recorder.Body.String(), "SESSION_UNAVAILABLE") || strings.Contains(recorder.Body.String(), "synthetic-database-secret") {
		t.Fatalf("unsafe session dependency response status=%d", recorder.Code)
	}
}
