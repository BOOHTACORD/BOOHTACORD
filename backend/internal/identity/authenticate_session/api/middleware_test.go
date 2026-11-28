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

func TestRequireAddsVerifiedPrincipalToContext(t *testing.T) {
	expiresAt := time.Now().Add(session.AbsoluteLifetime)
	want := authenticatesession.Principal{AccountID: "account-1", Role: "MEMBER", ExpiresAt: expiresAt}
	middleware := Require(authenticatorFunc(func(_ context.Context, token string) (authenticatesession.Principal, error) {
		if token != "opaque-token" {
			t.Fatalf("token = %q", token)
		}
		return want, nil
	}))
	next := http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		principal, ok := PrincipalFrom(request.Context())
		if !ok || principal != want {
			t.Fatalf("principal = %#v, ok = %t", principal, ok)
		}
		writer.WriteHeader(http.StatusNoContent)
	})
	request := httptest.NewRequest(http.MethodGet, "/protected", nil)
	request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "opaque-token"})
	recorder := httptest.NewRecorder()

	middleware(next).ServeHTTP(recorder, request)

	if recorder.Code != http.StatusNoContent {
		t.Fatalf("status = %d", recorder.Code)
	}
	if len(recorder.Result().Cookies()) != 0 {
		t.Fatal("protected response must not replace a newer account cookie")
	}
}

func TestRequireRejectsMissingOrRevokedSession(t *testing.T) {
	middleware := Require(authenticatorFunc(func(context.Context, string) (authenticatesession.Principal, error) {
		return authenticatesession.Principal{}, authenticatesession.ErrUnauthenticated
	}))
	next := http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Fatal("next must not run") })

	for _, request := range []*http.Request{
		httptest.NewRequest(http.MethodGet, "/protected", nil),
		func() *http.Request {
			request := httptest.NewRequest(http.MethodGet, "/protected", nil)
			request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "revoked-token"})
			return request
		}(),
	} {
		recorder := httptest.NewRecorder()
		middleware(next).ServeHTTP(recorder, request)
		if recorder.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d", recorder.Code)
		}
	}
}

type authenticatorFunc func(context.Context, string) (authenticatesession.Principal, error)

func (function authenticatorFunc) Authenticate(context context.Context, token string) (authenticatesession.Principal, error) {
	return function(context, token)
}
