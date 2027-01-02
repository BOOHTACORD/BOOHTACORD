package releasevoiceleaseapi

import (
	"context"
	"crypto/sha256"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
	releasevoicelease "voice-platform/backend/internal/voice/release_voice_lease"
)

func TestHandlerReleasesOnlyAuthenticatedSessionLease(t *testing.T) {
	digest := sha256.Sum256([]byte("session"))
	var captured releasevoicelease.Input
	handler := NewHandler(releaserFunc(func(_ context.Context, input releasevoicelease.Input) error { captured = input; return nil }))
	request := httptest.NewRequest(http.MethodDelete, "/api/v1/voice/leases/lease-1", nil)
	request.SetPathValue("leaseID", "lease-1")
	request = request.WithContext(sessionapi.WithPrincipal(request.Context(), authenticatesession.Principal{AccountID: "user-1", SessionDigest: digest}))
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusNoContent || captured.LeaseID != "lease-1" || captured.SessionDigest != digest {
		t.Fatalf("status = %d, input = %#v", recorder.Code, captured)
	}
}

type releaserFunc func(context.Context, releasevoicelease.Input) error

func (function releaserFunc) Release(context context.Context, input releasevoicelease.Input) error {
	return function(context, input)
}

func TestManualLeaveHeaderRequiresOneExactParticipantAndNoRecovery(t *testing.T) {
	const header = "X-Voice-Leave-Participant"
	for _, tc := range []struct {
		name     string
		values   []string
		recovery bool
		want     int
	}{
		{"absent", nil, false, 204},
		{"minimum", []string{"PA_a"}, false, 204},
		{"maximum", []string{"PA_" + strings.Repeat("X7_-", 16)}, false, 204},
		{"empty", []string{""}, false, 400},
		{"duplicate", []string{"PA_a", "PA_a"}, false, 400},
		{"combined", []string{"PA_a, PA_b"}, false, 400},
		{"wrong-kind", []string{"RM_a"}, false, 400},
		{"lowercase", []string{"pa_x"}, false, 400},
		{"empty-suffix", []string{"PA_"}, false, 400},
		{"long", []string{"PA_" + strings.Repeat("a", 65)}, false, 400},
		{"punctuation", []string{"PA_x:"}, false, 400},
		{"recovery", []string{"PA_a"}, true, 400},
	} {
		t.Run(tc.name, func(t *testing.T) {
			called := false
			handler := NewHandler(releaserFunc(func(context.Context, releasevoicelease.Input) error {
				called = true
				return nil
			}))
			request := httptest.NewRequest(http.MethodDelete, "/", nil)
			request.SetPathValue("leaseID", "22222222-2222-4222-8222-222222222222")
			for _, value := range tc.values {
				request.Header.Add(header, value)
			}
			if tc.recovery {
				request.Header.Set("X-Voice-Recovery-Channel", "11111111-1111-4111-8111-111111111111")
			}
			principal := authenticatesession.Principal{AccountID: "user-1", SessionDigest: sha256.Sum256([]byte("session"))}
			request = request.WithContext(sessionapi.WithPrincipal(request.Context(), principal))
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != tc.want || called != (tc.want == 204) || response.Header().Get(header) != "" || strings.Contains(response.Body.String(), "PA_") {
				t.Fatalf("status=%d called=%t", response.Code, called)
			}
		})
	}
}
