package removelivekitparticipant

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRemoveConfirmsExactAbsentLeaseInOccupiedRoom(t *testing.T) {
	for _, tc := range []struct {
		name, participants, response string
		wantRemove                   bool
		want                         error
	}{
		{"another participant", `{"participants":[{"identity":"voice-lease:33333333-3333-4333-8333-333333333333"}]}`, "", false, ErrParticipantAbsent},
		{"target present", `{"participants":[{"identity":"voice-lease:` + testLeaseID + `"}]}`, "{}", true, nil},
		{"malformed roster", `{"participants":[{}]}`, "failure", true, ErrRoomServiceUnavailable},
	} {
		t.Run(tc.name, func(t *testing.T) {
			removed := false
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				switch {
				case strings.HasSuffix(r.URL.Path, "/ListRooms"):
					_, _ = w.Write([]byte(`{"rooms":[{"name":"voice:` + testChannelID + `"}]}`))
				case strings.HasSuffix(r.URL.Path, "/ListParticipants"):
					verifyRoomServiceToken(t, r.Header.Get("Authorization"))
					_, _ = w.Write([]byte(tc.participants))
				case strings.HasSuffix(r.URL.Path, "/RemoveParticipant"):
					removed = true
					if tc.response == "failure" {
						w.WriteHeader(http.StatusServiceUnavailable)
						_, _ = w.Write([]byte(`{"code":"unavailable","msg":"fixture unavailable"}`))
					} else {
						_, _ = w.Write([]byte(tc.response))
					}
				default:
					t.Errorf("unexpected RoomService method %s", r.URL.Path)
				}
			}))
			defer server.Close()
			client, err := New(Config{URL: server.URL, APIKey: testAPIKey, APISecret: testAPISecret})
			if err != nil {
				t.Fatal(err)
			}
			if err := client.Remove(context.Background(), testLeaseID, testChannelID); !errors.Is(err, tc.want) || removed != tc.wantRemove {
				t.Fatalf("error=%v remove called=%t", err, removed)
			}
		})
	}
}
