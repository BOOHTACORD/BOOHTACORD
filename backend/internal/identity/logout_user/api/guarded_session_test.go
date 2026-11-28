package logoutapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"voice-platform/backend/internal/identity/authenticate_session"
	"voice-platform/backend/internal/identity/session"
)

type sessionAuthenticatorFunc func(context.Context, string) (authenticatesession.Principal, error)

func (f sessionAuthenticatorFunc) Authenticate(ctx context.Context, token string) (authenticatesession.Principal, error) {
	return f(ctx, token)
}

func TestGuardedLogoutUsesVerifiedCookieAccountWithoutRewritingCookie(t *testing.T) {
	for _, test := range []struct {
		name, expected, actual string
		err                    error
		status                 int
		revoke                 bool
	}{
		{"same account", "account-a", "account-a", nil, 204, true},
		{"switched account", "account-a", "account-b", nil, 409, false},
		{"inactive cookie cleanup", "account-a", "", authenticatesession.ErrUnauthenticated, 204, true},
		{"database failure", "account-a", "", errors.New("unavailable"), 500, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			called := false
			service := logouterFunc(func(_ context.Context, token string) error {
				called = true
				if token != "exact-cookie" {
					t.Fatal("different cookie revoked")
				}
				return nil
			})
			authenticate := sessionAuthenticatorFunc(func(_ context.Context, token string) (authenticatesession.Principal, error) {
				if token != "exact-cookie" {
					t.Fatal("different cookie authenticated")
				}
				return authenticatesession.Principal{AccountID: test.actual}, test.err
			})
			request := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
			request.Header.Set("X-Account-ID", test.expected)
			request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "exact-cookie"})
			response := httptest.NewRecorder()
			NewHandler(service, authenticate).ServeHTTP(response, request)
			if response.Code != test.status || called != test.revoke || len(response.Result().Cookies()) != 0 {
				t.Fatalf("status=%d revoke=%t cookie_count=%d", response.Code, called, len(response.Result().Cookies()))
			}
		})
	}
}

func TestGuardedLogoutWithoutCookieIsIdempotentAndDoesNotClearNewerCookie(t *testing.T) {
	service := logouterFunc(func(context.Context, string) error { t.Fatal("revocation without cookie"); return nil })
	authenticate := sessionAuthenticatorFunc(func(context.Context, string) (authenticatesession.Principal, error) {
		t.Fatal("authentication without cookie")
		return authenticatesession.Principal{}, nil
	})
	request := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	request.Header.Set("X-Account-ID", "account-a")
	response := httptest.NewRecorder()
	NewHandler(service, authenticate).ServeHTTP(response, request)
	if response.Code != 204 || len(response.Result().Cookies()) != 0 {
		t.Fatalf("status=%d cookie_count=%d", response.Code, len(response.Result().Cookies()))
	}
}
