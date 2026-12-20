package snapshotlivekitpresence

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

const recoveryRoom = "voice:88888888-8888-4888-8888-888888888888"
const recoveryLease = "99999999-9999-4999-8999-999999999999"

func TestLiveRoomReadsRecoverAbandonedRoom(t *testing.T) {
	for _, operation := range []string{"metrics", "roster", "exact_lease"} {
		t.Run(operation, func(t *testing.T) {
			var creates, reads atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				claims := verifyGrant(t, r.Header.Get("Authorization"))
				switch r.URL.Path {
				case "/twirp/livekit.RoomService/ListRooms":
					if operation == "exact_lease" {
						_, _ = w.Write([]byte(`{"rooms":[{"name":"` + recoveryRoom + `"}]}`))
					} else {
						_, _ = w.Write([]byte(`{"rooms":[{"name":"` + testRoom + `"},{"name":"` + recoveryRoom + `"}]}`))
					}
				case "/twirp/livekit.RoomService/ListParticipants":
					if claims.Video.Room == testRoom {
						_, _ = w.Write([]byte(`{"participants":[{"identity":"voice-lease:` + recoveryLease + `","state":"ACTIVE","tracks":[{"type":"VIDEO","source":"SCREEN_SHARE"}]}]}`))
						return
					}
					if !claims.Video.RoomAdmin || claims.Video.Room != recoveryRoom || claims.Video.RoomCreate {
						t.Error("participant read must use exact room-admin grant")
					}
					if reads.Add(1) == 1 {
						w.WriteHeader(http.StatusServiceUnavailable)
						_, _ = w.Write([]byte(`{"code":"unavailable","msg":"twirp error unknown: no response from servers"}`))
						return
					}
					_, _ = w.Write([]byte(`{"participants":[]}`))
				case "/twirp/livekit.RoomService/CreateRoom":
					creates.Add(1)
					if !claims.Video.RoomCreate || claims.Video.RoomAdmin || claims.Video.RoomList || claims.Video.Room != recoveryRoom {
						t.Error("recovery requires a dedicated exact-room creation grant")
					}
					var body map[string]any
					if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body) != 1 || body["name"] != recoveryRoom {
						t.Errorf("recovery must preserve existing room settings: %v", err)
					}
					_, _ = w.Write([]byte(`{"name":"` + recoveryRoom + `"}`))
				default:
					t.Errorf("unexpected RoomService method %s", r.URL.Path)
				}
			}))
			defer server.Close()
			client, _ := New(Config{URL: server.URL, APIKey: "test-key", APISecret: "test-secret"})
			ctx := context.Background()
			switch operation {
			case "metrics":
				snapshot, err := client.Snapshot(ctx)
				if err != nil || snapshot != (Snapshot{Participants: 1, Streams: 1, ScreenStreams: 1}) {
					t.Fatalf("snapshot=%+v err=%v", snapshot, err)
				}
			case "roster":
				activeID := strings.TrimPrefix(testRoom, "voice:")
				abandonedID := strings.TrimPrefix(recoveryRoom, "voice:")
				snapshot, err := client.SnapshotRooms(ctx, []string{activeID, abandonedID})
				if err != nil || len(snapshot[activeID]) != 1 || len(snapshot[abandonedID]) != 0 {
					t.Fatalf("roster=%+v err=%v", snapshot, err)
				}
			case "exact_lease":
				present, err := client.HasRoomParticipant(ctx, strings.TrimPrefix(recoveryRoom, "voice:"), recoveryLease)
				if err != nil || present {
					t.Fatalf("present=%t err=%v", present, err)
				}
			}
			if creates.Load() != 1 || reads.Load() != 2 {
				t.Fatalf("creates=%d participant reads=%d", creates.Load(), reads.Load())
			}
		})
	}
}
