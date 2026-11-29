package authroutes

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	runtimeconfig "voice-platform/backend/internal/config/runtime"
	loginuser "voice-platform/backend/internal/identity/login_user"
	loginapi "voice-platform/backend/internal/identity/login_user/api"
)

type natLoginer func(context.Context, loginuser.Input) (loginuser.Result, error)

func (f natLoginer) Login(ctx context.Context, input loginuser.Input) (loginuser.Result, error) {
	return f(ctx, input)
}

func TestDefaultNAT20CompositionKeepsAccountAndSourceBudgets(t *testing.T) {
	values := map[string]string{"PUBLIC_ORIGIN": "https://example.test", "ATTACHMENTS_DIRECTORY": "/attachments", "LIVEKIT_PUBLIC_WS_URL": "wss://example.test", "LIVEKIT_PRIVATE_HTTP_URL": "http://livekit:7880", "LIVEKIT_API_KEY": "test-key", "LIVEKIT_API_SECRET": "test-secret"}
	config, err := runtimeconfig.Load(func(key string) string { return values[key] })
	if err != nil {
		t.Fatal(err)
	}
	calls := make(map[string]int)
	login := natLoginer(func(_ context.Context, input loginuser.Input) (loginuser.Result, error) {
		calls[input.Login]++
		return loginuser.Result{Token: "synthetic-" + input.Login, ExpiresAt: time.Now().Add(time.Hour)}, nil
	})
	handler := BoundLogin(config.OriginMiddleware(loginLimits(config,
		loginapi.NewHandlerWithAdmissionAndFailures(login, config.LoginAdmission, config.LoginFailures))))
	request := func(source, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("POST", "/api/v1/auth/login", strings.NewReader(body))
		r.RemoteAddr = source + ":1234"
		r.Header.Set("Origin", values["PUBLIC_ORIGIN"])
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	for cohort, source := range []string{"192.0.2.1", "192.0.2.2"} {
		for index := range 20 {
			if cohort == 1 {
				index = 19 - index
			}
			body := fmt.Sprintf(`{"login":"QA_MEMBER_%02d","password":"synthetic"}`, index)
			response := request(source, body)
			if response.Code != 204 || len(response.Result().Cookies()) != 1 || response.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("cohort %d member %d: status %d", cohort, index, response.Code)
			}
		}
	}
	for range 12 {
		if response := request("192.0.2.1", "{}"); response.Code != http.StatusUnauthorized {
			// Empty login is invalid before account work, but still consumes source quota.
			t.Fatalf("remaining source admission: %d", response.Code)
		}
	}
	response := request("192.0.2.1", `{"login":"qa_member_00","password":"synthetic"}`)
	if response.Code != 429 || response.Header().Get("Retry-After") == "" || len(response.Result().Cookies()) != 0 || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("source overflow omitted safe bounded refusal")
	}
	if len(calls) != 20 {
		t.Fatal("NAT cohort did not preserve distinct normalized accounts")
	}
	for _, count := range calls {
		if count != 2 {
			t.Fatal("source overflow reached account work or a cohort was lost")
		}
	}
}
