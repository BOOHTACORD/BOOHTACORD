package loginapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	loginuser "voice-platform/backend/internal/identity/login_user"
)

func TestRejectedLoginHasOnePublicContract(t *testing.T) {
	for _, failure := range []error{loginuser.ErrInvalidCredentials, loginuser.ErrBlocked,
		fmt.Errorf("wrapped: %w", loginuser.ErrBlocked)} {
		t.Run(failure.Error(), func(t *testing.T) {
			handler := NewHandler(loginerFunc(func(context.Context, loginuser.Input) (loginuser.Result, error) {
				return loginuser.Result{}, failure
			}))
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/api/v1/auth/login",
				strings.NewReader(`{"login":"synthetic","password":"synthetic"}`)))
			var body struct{ Error map[string]string }
			if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			if response.Code != 401 || body.Error["code"] != "UNAUTHENTICATED" ||
				body.Error["message"] != "Неверный логин или пароль" || len(body.Error) != 3 {
				t.Fatalf("public rejection differs: status=%d", response.Code)
			}
			if response.Header().Get("Cache-Control") != "no-store" ||
				response.Header().Get("Content-Type") != "application/json; charset=utf-8" ||
				len(response.Result().Cookies()) != 0 || response.Header().Get("Retry-After") != "" {
				t.Fatal("negative login must be noncacheable, cookieless and without retry")
			}
		})
	}
}

func TestLoginValidationAndInternalFailureStayDistinctAndNoncacheable(t *testing.T) {
	for _, test := range []struct {
		body   string
		err    error
		status int
		code   string
	}{
		{`{"login":`, nil, 400, "VALIDATION_FAILED"},
		{`{"login":"synthetic","password":"synthetic"}`, fmt.Errorf("synthetic infrastructure"), 500, "INTERNAL"},
	} {
		response := httptest.NewRecorder()
		handler := NewHandler(loginerFunc(func(context.Context, loginuser.Input) (loginuser.Result, error) {
			return loginuser.Result{}, test.err
		}))
		handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", strings.NewReader(test.body)))
		if response.Code != test.status || !strings.Contains(response.Body.String(), `"`+test.code+`"`) ||
			response.Header().Get("Cache-Control") != "no-store" || len(response.Result().Cookies()) != 0 {
			t.Fatalf("safe failure contract differs: status=%d", response.Code)
		}
	}
}
