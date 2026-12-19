package screenpreviewlivekit

import (
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/livekit/protocol/livekit"
	"google.golang.org/protobuf/encoding/protojson"
)

func TestEnsureReplacesEndingGenerationOnlyAfterTerminal(t *testing.T) {
	root, channel, lease, generation := t.TempDir(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	directory := filepath.Join(root, lease, generation)
	frame := filepath.Join(directory, "frame.jpg")
	if err := os.MkdirAll(directory, 0777); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(frame, []byte("old frame"), 0600); err != nil {
		t.Fatal(err)
	}
	job := &livekit.EgressInfo{EgressId: "EG_ending", RoomName: "voice:" + channel, Status: livekit.EgressStatus_EGRESS_ENDING,
		Request: &livekit.EgressInfo_Participant{Participant: &livekit.ParticipantEgressRequest{
			RoomName: "voice:" + channel, Identity: "voice-lease:" + lease, ScreenShare: true,
			ImageOutputs: []*livekit.ImageOutput{{FilenamePrefix: filepath.Join(directory, "frame")}},
		}},
	}
	listCalls, starts := 0, 0
	transport := roundTripFunc(func(request *http.Request) (*http.Response, error) {
		var body []byte
		var err error
		switch request.URL.Path {
		case "/twirp/livekit.Egress/ListEgress":
			listCalls++
			if listCalls == 2 {
				if err := os.WriteFile(frame, []byte("last frame"), 0600); err != nil {
					t.Errorf("removed while ending: %v", err)
				}
				job.Status = livekit.EgressStatus_EGRESS_COMPLETE
			}
			body, err = protojson.Marshal(&livekit.ListEgressResponse{Items: []*livekit.EgressInfo{job}})
		case "/twirp/livekit.Egress/StartParticipantEgress":
			starts++
			if listCalls != 2 {
				t.Error("replacement started before terminal evidence")
			}
			if _, err := os.Stat(frame); !errors.Is(err, os.ErrNotExist) {
				t.Error("old frame survives replacement")
			}
			body = []byte(`{"egress_id":"EG_replacement","status":"EGRESS_STARTING"}`)
		default:
			return nil, errors.New("unexpected Egress method")
		}
		if err != nil {
			return nil, err
		}
		return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(string(body))), Request: request}, nil
	})
	capture, err := NewCapturer(Config{URL: "http://livekit.test", APIKey: "api-key", APISecret: "api-secret", PreviewRoot: root, HTTPTransport: transport})
	if err != nil {
		t.Fatal(err)
	}
	if err := capture.Ensure(t.Context(), channel, lease, generation, "screen"); err != nil {
		t.Fatal(err)
	}
	if starts != 1 || listCalls != 2 {
		t.Fatalf("ending job was reused: list=%d start=%d", listCalls, starts)
	}
}
