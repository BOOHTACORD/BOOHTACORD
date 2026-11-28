package sessionapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
	"voice-platform/backend/internal/identity/authenticate_session"
	"voice-platform/backend/internal/identity/session"
)

func TestProtectedReplyCannotRestorePreviousAccountCookie(t *testing.T) {
	principal := authenticatesession.Principal{AccountID: "previous-account", Role: "MEMBER", ExpiresAt: time.Now().Add(time.Hour)}
	auth := authenticatorFunc(func(context.Context, string) (authenticatesession.Principal, error) { return principal, nil })
	called := false
	handler := Require(auth)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got, ok := PrincipalFrom(r.Context())
		if !ok || got.AccountID != principal.AccountID {
			t.Fatal("verified principal lost")
		}
		called = true
		w.WriteHeader(http.StatusNoContent)
	}))
	request := httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
	request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "previous-session"})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusNoContent || !called || len(response.Result().Cookies()) != 0 || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("status=%d called=%t cookie_count=%d", response.Code, called, len(response.Result().Cookies()))
	}
}

func TestExplicitSessionRestoreRemainsPersistentButCannotBeCached(t *testing.T) {
	principal := authenticatesession.Principal{AccountID: "current-account", Role: "MEMBER", ExpiresAt: time.Now().Add(time.Hour)}
	auth := authenticatorFunc(func(context.Context, string) (authenticatesession.Principal, error) { return principal, nil })
	request := httptest.NewRequest(http.MethodGet, "/api/v1/auth/session", nil)
	request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "existing-session"})
	response := httptest.NewRecorder()
	Optional(auth)(CurrentHandler()).ServeHTTP(response, request)
	if response.Code != 200 || response.Header().Get("Cache-Control") != "no-store" || len(response.Result().Cookies()) != 1 {
		t.Fatalf("status=%d cache=%q cookie_count=%d", response.Code, response.Header().Get("Cache-Control"), len(response.Result().Cookies()))
	}
}

func TestSessionMiddlewarePreservesPrivateNoStoreRoutePolicy(t *testing.T) {
	for _, middleware := range []func(Authenticator) func(http.Handler) http.Handler{Require, Optional} {
		for _, policy := range []struct{ before, after string }{
			{"", "no-store"},
			{"private, no-store, max-age=0", "private, no-store, max-age=0"},
			{"private, No-Store", "private, No-Store"},
			{"public, max-age=3600", "no-store"},
			{"x-no-store", "no-store"},
		} {
			auth := authenticatorFunc(func(context.Context, string) (authenticatesession.Principal, error) {
				return authenticatesession.Principal{AccountID: "owner", ExpiresAt: time.Now().Add(time.Hour)}, nil
			})
			request := httptest.NewRequest(http.MethodGet, "/private", nil)
			request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "exact-session"})
			response := httptest.NewRecorder()
			response.Header().Set("Cache-Control", policy.before)
			middleware(auth)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusNoContent)
			})).ServeHTTP(response, request)
			if response.Code != 204 || response.Header().Get("Cache-Control") != policy.after {
				t.Errorf("policy %q: status=%d cache=%q", policy.before, response.Code, response.Header().Get("Cache-Control"))
			}
		}
	}
}
