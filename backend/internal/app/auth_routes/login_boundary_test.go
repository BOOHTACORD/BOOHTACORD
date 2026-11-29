package authroutes

import (
	"net/http"
	"net/http/httptest"
	"testing"

	origincheck "voice-platform/backend/internal/security/origin_check"
)

func TestLoginBoundaryPrecedesOriginAndLeavesOtherRoutesAlone(t *testing.T) {
	origin, err := origincheck.New("https://example.test")
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/channels"} {
		called := false
		handler := BoundLogin(origin(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { called = true })))
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest("POST", path, nil))
		if response.Code != 403 || called {
			t.Fatal("Origin enforcement bypassed")
		}
		if path == "/api/v1/auth/login" {
			if response.Header().Get("Connection") != "close" || response.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("early login Origin rejection can drain an unread body")
			}
		} else if response.Header().Get("Connection") != "" || response.Header().Get("Cache-Control") != "" {
			t.Fatal("non-login policy changed")
		}
	}
}
