package releasevoiceleaseapi

import (
	"context"
	"crypto/sha256"
	"net/http"
	"net/http/httptest"
	"testing"

	auth "voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
	release "voice-platform/backend/internal/voice/release_voice_lease"
)

func TestRecoveryCancellationAcknowledgedOnlyAfterStoreSuccess(t *testing.T) {
	for _, fail := range []bool{false, true} {
		handler := NewHandler(releaserFunc(func(_ context.Context, input release.Input) error {
			if input.IntentChannelID != "channel" {
				t.Fatal("missing channel")
			}
			if fail {
				return release.ErrIntentUnavailable
			}
			return nil
		}))
		request := httptest.NewRequest(http.MethodDelete, "/", nil)
		request.Header.Set("X-Voice-Recovery-Channel", "channel")
		request.SetPathValue("leaseID", "intent")
		request = request.WithContext(sessionapi.WithPrincipal(request.Context(), auth.Principal{AccountID: "user", SessionDigest: sha256.Sum256([]byte("session"))}))
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if !fail && (response.Code != 204 || response.Header().Get("X-Voice-Recovery-Cancelled") != "1") {
			t.Fatal("missing cancellation acknowledgment")
		}
		if fail && (response.Code != 404 || response.Header().Get("X-Voice-Recovery-Cancelled") != "") {
			t.Fatal("failed cancellation acknowledged")
		}
	}
}
