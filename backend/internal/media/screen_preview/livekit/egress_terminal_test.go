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
)

func TestReconcileWaitsForTerminalEgressBeforeRemovingGeneration(t *testing.T) {
	reconcileTerminalFixture(t, false)
}

func TestReconcilePreservesGenerationWhenTerminalStatusCannotBeRead(t *testing.T) {
	reconcileTerminalFixture(t, true)
}

func reconcileTerminalFixture(t *testing.T, failTerminalProbe bool) {
	t.Helper()
	lease, generation, room := uuid.NewString(), uuid.NewString(), "voice:"+uuid.NewString()
	root := t.TempDir()
	dir := filepath.Join(root, lease, generation)
	frame := filepath.Join(dir, "frame.jpeg")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(frame, []byte("initial JPEG"), 0600); err != nil {
		t.Fatal(err)
	}
	const id = "EG_terminal_test"
	job := &livekit.EgressInfo{
		EgressId: id, RoomName: room, Status: livekit.EgressStatus_EGRESS_ACTIVE,
		Request: &livekit.EgressInfo_Participant{Participant: &livekit.ParticipantEgressRequest{
			RoomName: room, Identity: "voice-lease:" + lease, ScreenShare: true,
			ImageOutputs: []*livekit.ImageOutput{{FilenamePrefix: filepath.Join(dir, "frame")}},
		}},
	}
	stopCalls, terminalPolls := 0, 0
	transport := roundTripFunc(func(request *http.Request) (*http.Response, error) {
		var body []byte
		var err error
		switch request.URL.Path {
		case "/twirp/livekit.Egress/ListEgress":
			var filter map[string]any
			if err := json.NewDecoder(request.Body).Decode(&filter); err != nil {
				return nil, err
			}
			if stopCalls > 0 {
				terminalPolls++
				if failTerminalProbe {
					return nil, errors.New("terminal status temporarily unavailable")
				}
				if filter["egress_id"] != id || filter["active"] == true {
					t.Errorf("terminal poll did not use the job identifier and allow completed jobs: %v", filter)
				}
				if err := os.WriteFile(frame, []byte("final JPEG"), 0600); err != nil {
					t.Errorf("generation was deleted before final JPEG write: %v", err)
				}
				job.Status = livekit.EgressStatus_EGRESS_COMPLETE
			}
			body, err = protojson.Marshal(&livekit.ListEgressResponse{Items: []*livekit.EgressInfo{job}})
		case "/twirp/livekit.Egress/StopEgress":
			stopCalls++
			job.Status = livekit.EgressStatus_EGRESS_ENDING
			body, err = protojson.Marshal(job)
		default:
			return nil, errors.New("unexpected Egress RPC")
		}
		if err != nil {
			return nil, err
		}
		return &http.Response{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(string(body))), Request: request}, nil
	})
	capture, err := NewCapturer(Config{URL: "http://livekit.test", APIKey: "api-key", APISecret: "api-secret", PreviewRoot: root, HTTPTransport: transport})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	err = capture.Reconcile(ctx, nil)
	if failTerminalProbe {
		if !errors.Is(err, ErrUnavailable) || terminalPolls == 0 {
			t.Fatalf("uncertain terminal state should defer cleanup: polls=%d error=%v", terminalPolls, err)
		}
		if _, err := os.Stat(frame); err != nil {
			t.Fatalf("generation was removed despite unavailable terminal status: %v", err)
		}
		return
	}
	if err != nil {
		t.Fatal(err)
	}
	if stopCalls != 1 || terminalPolls == 0 {
		t.Fatalf("directory cleanup ran before terminal status confirmation: stops=%d polls=%d", stopCalls, terminalPolls)
	}
	if _, err := os.Stat(dir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("completed generation directory remains: %v", err)
	}
}
