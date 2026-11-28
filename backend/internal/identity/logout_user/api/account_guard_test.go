package logoutapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"voice-platform/backend/internal/identity/authenticate_session"
	"voice-platform/backend/internal/identity/session"
)

func TestUnverifiedAccountCannotTerminateCookieSession(t *testing.T) {
	called := false
	handler := NewHandler(logouterFunc(func(context.Context, string) error { called = true; return nil }))
	request := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	request.Header.Set("X-Account-ID", "previous-account")
	request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "current-session"})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusConflict || called || len(response.Result().Cookies()) != 0 {
		t.Fatalf("status=%d revoke=%t cookie_count=%d", response.Code, called, len(response.Result().Cookies()))
	}
}

func TestInactiveGuardedCookieStillRunsAuthoritativeRevocationCleanup(t *testing.T) {
	called := false
	service := logouterFunc(func(_ context.Context, token string) error {
		called = true
		if token != "inactive-cookie" {
			t.Fatal("different cookie revoked")
		}
		return nil
	})
	authenticate := sessionAuthenticatorFunc(func(context.Context, string) (authenticatesession.Principal, error) {
		return authenticatesession.Principal{}, authenticatesession.ErrUnauthenticated
	})
	request := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	request.Header.Set("X-Account-ID", "former-account")
	request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "inactive-cookie"})
	response := httptest.NewRecorder()
	NewHandler(service, authenticate).ServeHTTP(response, request)
	if response.Code != 204 || !called || len(response.Result().Cookies()) != 0 {
		t.Fatalf("status=%d cleanup=%t cookie_count=%d", response.Code, called, len(response.Result().Cookies()))
	}
}
