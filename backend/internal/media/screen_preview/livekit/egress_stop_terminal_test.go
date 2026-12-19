package screenpreviewlivekit

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/livekit/protocol/livekit"
	"google.golang.org/protobuf/encoding/protojson"
	screenpreview "voice-platform/backend/internal/media/screen_preview"
)

func TestStopPreservesGenerationUntilEgressTerminal(t *testing.T) {
	for _, tc := range []struct {
		name        string
		known, fail bool
	}{
		{"known lease", true, false}, {"unknown lease", false, false}, {"uncertain terminal", true, true},
	} {
		t.Run(tc.name, func(t *testing.T) { stopTerminalFixture(t, tc.known, tc.fail) })
	}
}

func stopTerminalFixture(t *testing.T, known, fail bool) {
	root := t.TempDir()
	lease, generation, channel := uuid.NewString(), uuid.NewString(), uuid.NewString()
	dir := filepath.Join(root, lease, generation)
	frame := filepath.Join(dir, "frame.jpg")
	if err := os.MkdirAll(dir, 0777); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(frame, []byte("first frame"), 0600); err != nil {
		t.Fatal(err)
	}

	const egressID = "EG_stop_terminal"
	job := &livekit.EgressInfo{EgressId: egressID, RoomName: "voice:" + channel, Status: livekit.EgressStatus_EGRESS_ACTIVE,
		Request: &livekit.EgressInfo_Participant{Participant: &livekit.ParticipantEgressRequest{
			RoomName: "voice:" + channel, Identity: "voice-lease:" + lease, ScreenShare: true,
			ImageOutputs: []*livekit.ImageOutput{{FilenamePrefix: filepath.Join(dir, "frame")}},
		}},
	}
	stopped, polled := false, false
	transport := roundTripFunc(func(request *http.Request) (*http.Response, error) {
		var message []byte
		var err error
		switch request.URL.Path {
		case "/twirp/livekit.Egress/ListEgress":
			var filter map[string]any
			if err := json.NewDecoder(request.Body).Decode(&filter); err != nil {
				return nil, err
			}
			if stopped {
				polled = true
				if filter["egress_id"] != egressID || filter["active"] == true {
					t.Error("terminal read is not job-scoped")
				}
				if fail {
					return nil, errors.New("terminal unavailable")
				}
				if err := os.WriteFile(frame, []byte("last frame"), 0600); err != nil {
					t.Errorf("last frame could not be written before completion: %v", err)
				}
				job.Status = livekit.EgressStatus_EGRESS_COMPLETE
			}
			message, err = protojson.Marshal(&livekit.ListEgressResponse{Items: []*livekit.EgressInfo{job}})
		case "/twirp/livekit.Egress/StopEgress":
			stopped = true
			job.Status = livekit.EgressStatus_EGRESS_ENDING
			message, err = protojson.Marshal(job)
		default:
			return nil, errors.New("unexpected Egress method")
		}
		if err != nil {
			return nil, err
		}
		return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(string(message))), Request: request}, nil
	})
	capture, err := NewCapturer(Config{URL: "http://livekit.test", APIKey: "api-key", APISecret: "api-secret", PreviewRoot: root, HTTPTransport: transport})
	if err != nil {
		t.Fatal(err)
	}
	if known {
		capture.active[captureKey(lease, generation)] = captureEntry{session: screenpreview.CaptureSession{LeaseID: lease, GenerationID: generation}, channelID: channel, trackSID: "screen", egressID: egressID}
	}
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	err = capture.Stop(ctx, lease, generation, "screen")
	if !stopped || !polled {
		t.Fatalf("cleanup occurred before terminal evidence: stopped=%t polled=%t", stopped, polled)
	}
	if fail {
		if !errors.Is(err, ErrUnavailable) {
			t.Fatalf("expected unavailable, got %v", err)
		}
		if _, err := os.Stat(frame); err != nil {
			t.Fatalf("uncertain writer lost directory: %v", err)
		}
		if len(capture.Active()) != 1 {
			t.Fatal("cleanup ownership was lost")
		}
		return
	}
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(dir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("terminal generation remains: %v", err)
	}
}
