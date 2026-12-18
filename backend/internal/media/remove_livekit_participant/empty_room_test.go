package removelivekitparticipant

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/livekit/protocol/auth"
)

func TestRemoveConfirmsAuthoritativeEmptyRoomWithoutWaitingForRemove(t *testing.T) {
	var listed, removed atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if !strings.HasSuffix(r.URL.Path, "/ListRooms") {
			removed.Store(true)
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		listed.Store(true)
		var body struct {
			Names []string `json:"names"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Names) != 1 || body.Names[0] != "voice:"+testChannelID {
			t.Error("room lookup must be scoped to the exact channel")
		}
		token, err := auth.ParseAPIToken(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
		if err != nil {
			t.Error("missing valid private room-list credential")
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_, claims, err := token.Verify(testAPISecret)
		if err != nil || claims.Video == nil || !claims.Video.RoomList || claims.Video.RoomAdmin {
			t.Error("unexpected room-list grant")
		}
		_, _ = w.Write([]byte(`{"rooms":[]}`))
	}))
	defer server.Close()
	client, err := New(Config{URL: server.URL, APIKey: testAPIKey, APISecret: testAPISecret})
	if err != nil {
		t.Fatal(err)
	}
	err = client.Remove(context.Background(), testLeaseID, testChannelID)
	if !errors.Is(err, ErrParticipantAbsent) || !listed.Load() || removed.Load() {
		t.Fatalf("error=%v listed=%t remove called=%t", err, listed.Load(), removed.Load())
	}
}

func TestRemoveDoesNotTreatUnavailablePresenceAsAbsent(t *testing.T) {
	var listed, removed atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/twirp/livekit.RoomService/ListRooms":
			listed.Store(true)
		case "/twirp/livekit.RoomService/RemoveParticipant":
			removed.Store(true)
		default:
			t.Error("unexpected RoomService method")
		}
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte(`{"code":"unavailable","msg":"fixture unavailable"}`))
	}))
	defer server.Close()
	client, err := New(Config{URL: server.URL, APIKey: testAPIKey, APISecret: testAPISecret})
	if err != nil {
		t.Fatal(err)
	}
	err = client.Remove(context.Background(), testLeaseID, testChannelID)
	if !errors.Is(err, ErrRoomServiceUnavailable) || !listed.Load() || !removed.Load() {
		t.Fatalf("error=%v listed=%t remove called=%t", err, listed.Load(), removed.Load())
	}
}

func servePresentRoom(t *testing.T, writer http.ResponseWriter, request *http.Request) bool {
	switch request.URL.Path {
	case "/twirp/livekit.RoomService/ListRooms":
		var body struct {
			Names []string `json:"names"`
		}
		if err := json.NewDecoder(request.Body).Decode(&body); err != nil || len(body.Names) != 1 || body.Names[0] != "voice:"+testChannelID {
			t.Error("room lookup was not scoped to the target channel")
		}
		writer.Header().Set("Content-Type", "application/json")
		_, _ = writer.Write([]byte(`{"rooms":[{"name":"voice:` + testChannelID + `"}]}`))
		return true
	case "/twirp/livekit.RoomService/ListParticipants":
		verifyRoomServiceToken(t, request.Header.Get("Authorization"))
		writer.Header().Set("Content-Type", "application/json")
		_, _ = writer.Write([]byte(`{"participants":[{"identity":"voice-lease:` + testLeaseID + `"}]}`))
		return true
	default:
		return false
	}
}
