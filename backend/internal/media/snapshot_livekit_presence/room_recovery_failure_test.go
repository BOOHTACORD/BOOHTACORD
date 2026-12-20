package snapshotlivekitpresence

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestRoomRecoveryDoesNotConvertUnavailableToAbsence(t *testing.T) {
	for _, tc := range []struct {
		name, firstError, createName, retryError string
		wantCreates                              int32
	}{
		{"generic dependency unavailable", "private failure", recoveryRoom, "", 0},
		{"wrong room returned", "no response from servers", testRoom, "", 1},
		{"retry remains unavailable", "no response from servers", recoveryRoom, "no response from servers", 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var creates, reads atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				switch r.URL.Path {
				case "/twirp/livekit.RoomService/ListRooms":
					_, _ = w.Write([]byte(`{"rooms":[{"name":"` + recoveryRoom + `"}]}`))
				case "/twirp/livekit.RoomService/CreateRoom":
					creates.Add(1)
					_, _ = w.Write([]byte(`{"name":"` + tc.createName + `"}`))
				case "/twirp/livekit.RoomService/ListParticipants":
					message := tc.firstError
					if reads.Add(1) > 1 {
						message = tc.retryError
					}
					w.WriteHeader(http.StatusServiceUnavailable)
					_ = json.NewEncoder(w).Encode(map[string]string{"code": "unavailable", "msg": message})
				default:
					t.Errorf("unexpected path %s", r.URL.Path)
				}
			}))
			defer server.Close()
			client, _ := New(Config{URL: server.URL, APIKey: "test-key", APISecret: "test-secret"})
			_, err := client.HasRoomParticipant(context.Background(), strings.TrimPrefix(recoveryRoom, "voice:"), recoveryLease)
			if !errors.Is(err, ErrUnavailable) || creates.Load() != tc.wantCreates || reads.Load() > 2 {
				t.Fatalf("creates=%d reads=%d err=%v", creates.Load(), reads.Load(), err)
			}
		})
	}
}
