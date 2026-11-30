package acquirevoiceleaseapi

import (
	"context"
	"crypto/sha256"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	auth "voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
	acquire "voice-platform/backend/internal/voice/acquire_voice_lease"
)

func TestRecoveryIntentHeaderReachesAuthenticatedAcquirer(t *testing.T) {
	var got acquire.Input
	handler := NewHandler(acquirerFunc(func(_ context.Context, input acquire.Input) (acquire.Result, error) {
		got = input
		return acquire.Result{ID: "server-lease", ChannelID: input.ChannelID}, nil
	}))
	request := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"transfer":false}`))
	request.Header.Set("X-Voice-Recovery-Intent", "4ab53c5f-92a6-4842-9039-8ecbb9f6cd65")
	request.SetPathValue("channelID", "channel")
	request = request.WithContext(sessionapi.WithPrincipal(request.Context(), auth.Principal{AccountID: "user", SessionDigest: sha256.Sum256([]byte("session"))}))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != 201 || got.IntentID != request.Header.Get("X-Voice-Recovery-Intent") || got.Transfer {
		t.Fatal("recovery intent header was not preserved")
	}
}
