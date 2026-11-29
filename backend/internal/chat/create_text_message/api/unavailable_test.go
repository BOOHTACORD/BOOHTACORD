package createtextmessageapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	svc "voice-platform/backend/internal/chat/create_text_message"
	auth "voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
)

func TestDatabaseDeadlineIsRetryableWithoutSecrets(t *testing.T) {
	for _, item := range []struct {
		err    error
		status int
	}{{context.DeadlineExceeded, 503}, {errors.New("synthetic-internal-secret"), 500}} {
		request := httptest.NewRequest("POST", "/api/v1/fixture/messages", strings.NewReader(`{"client_message_id":"fixture","body":"synthetic"}`))
		request = request.WithContext(sessionapi.WithPrincipal(request.Context(), auth.Principal{AccountID: "actor"}))
		recorder := httptest.NewRecorder()
		NewHandler(creatorFunc(func(context.Context, svc.Input) (svc.Result, error) { return svc.Result{}, item.err })).ServeHTTP(recorder, request)
		if recorder.Code != item.status || strings.Contains(recorder.Body.String(), "synthetic-internal-secret") || recorder.Header().Get("Set-Cookie") != "" {
			t.Fatalf("unsafe failure status=%d", recorder.Code)
		}
		if item.status == http.StatusServiceUnavailable && (recorder.Header().Get("Retry-After") != "1" || recorder.Header().Get("Cache-Control") != "no-store" || !strings.Contains(recorder.Body.String(), "MESSAGE_UNAVAILABLE")) {
			t.Fatal("missing retry contract")
		}
	}
}
