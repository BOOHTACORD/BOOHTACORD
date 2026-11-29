package sessionapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	auth "voice-platform/backend/internal/identity/authenticate_session"
	"voice-platform/backend/internal/identity/session"
)

func TestRealtimeDependencyFailureIsRetryableWithoutUpgradeOrCookie(t *testing.T) {
	for _, cause := range []error{context.DeadlineExceeded, context.Canceled, errors.New("private database detail")} {
		t.Run(cause.Error(), func(t *testing.T) {
			request := httptest.NewRequest("GET", "/api/v1/realtime?cap=voice_roster_v2", nil)
			request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "synthetic-cookie"})
			response := httptest.NewRecorder()
			Require(authenticatorFunc(func(context.Context, string) (auth.Principal, error) {
				return auth.Principal{}, cause
			}))(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
				t.Fatal("failed authentication reached WebSocket upgrade")
			})).ServeHTTP(response, request)
			if response.Code != 503 || response.Header().Get("Retry-After") != "1" || response.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("unavailable contract status=%d retry=%q", response.Code, response.Header().Get("Retry-After"))
			}
			if len(response.Result().Cookies()) != 0 || response.Header().Get("Upgrade") != "" {
				t.Fatal("failure upgraded or mutated cookie")
			}
			body := response.Body.String()
			if !strings.Contains(body, `"code":"REALTIME_UNAVAILABLE"`) || strings.Contains(body, cause.Error()) || strings.Contains(body, `"channels"`) {
				t.Fatal("failure omitted safe code or exposed dependency/false roster")
			}
		})
	}
}

func TestRealtimeInvalidSessionRemainsUnauthenticated(t *testing.T) {
	request := httptest.NewRequest("GET", "/api/v1/realtime", nil)
	request.AddCookie(&http.Cookie{Name: session.CookieName, Value: "synthetic-cookie"})
	response := httptest.NewRecorder()
	Require(authenticatorFunc(func(context.Context, string) (auth.Principal, error) {
		return auth.Principal{}, auth.ErrUnauthenticated
	}))(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Fatal("unauthorized upgrade") })).ServeHTTP(response, request)
	if response.Code != 401 || response.Header().Get("Retry-After") != "" || len(response.Result().Cookies()) != 0 {
		t.Fatal("invalid session was made transient or cookie changed")
	}
}
