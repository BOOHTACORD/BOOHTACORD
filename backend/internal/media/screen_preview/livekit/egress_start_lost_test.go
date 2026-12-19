package screenpreviewlivekit

import (
	"context"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/livekit/protocol/livekit"
	"google.golang.org/protobuf/encoding/protojson"
)

func TestFailedStartCanStopEgressWhenStartResponseWasLost(t *testing.T) {
	channelID, leaseID, generationID := uuid.NewString(), uuid.NewString(), uuid.NewString()
	var capture *Capturer
	var listCalls, stopCalls int
	transport := roundTripFunc(func(request *http.Request) (*http.Response, error) {
		var body string
		switch request.URL.Path {
		case "/twirp/livekit.Egress/ListEgress":
			listCalls++
			if listCalls == 1 {
				body = `{"items":[]}`
			} else {
				prefix, _ := capture.output(leaseID, generationID)
				info := &livekit.EgressInfo{
					EgressId: "EG_response_lost",
					RoomName: "voice:" + channelID,
					Status:   livekit.EgressStatus_EGRESS_STARTING,
					Request: &livekit.EgressInfo_Participant{Participant: &livekit.ParticipantEgressRequest{
						RoomName: "voice:" + channelID, Identity: "voice-lease:" + leaseID, ScreenShare: true,
						ImageOutputs: []*livekit.ImageOutput{{FilenamePrefix: prefix}},
					}},
				}
				encoded, err := protojson.Marshal(&livekit.ListEgressResponse{Items: []*livekit.EgressInfo{info}})
				if err != nil {
					t.Errorf("encode Egress list: %v", err)
				}
				body = string(encoded)
			}
		case "/twirp/livekit.Egress/StartParticipantEgress":
			return &http.Response{StatusCode: http.StatusInternalServerError, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(`{"code":"internal","msg":"lost response"}`)), Request: request}, nil
		case "/twirp/livekit.Egress/StopEgress":
			stopCalls++
			body = `{"egress_id":"EG_response_lost","status":"EGRESS_COMPLETE"}`
		default:
			t.Errorf("unexpected Egress request path %q", request.URL.Path)
			return &http.Response{StatusCode: http.StatusNotFound, Header: http.Header{}, Body: io.NopCloser(strings.NewReader("")), Request: request}, nil
		}
		return &http.Response{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(body)), Request: request}, nil
	})
	var err error
	capture, err = NewCapturer(Config{URL: "http://livekit.test", APIKey: "api-key", APISecret: "api-secret", PreviewRoot: t.TempDir(), HTTPTransport: transport})
	if err != nil {
		t.Fatal(err)
	}
	if err := capture.Ensure(context.Background(), channelID, leaseID, generationID, "screen-track"); err == nil {
		t.Fatal("lost Egress start response was accepted")
	}
	if _, err := os.Stat(capture.directory(leaseID, generationID)); err != nil {
		t.Fatalf("ambiguous response lost cleanup directory: %v", err)
	}
	if err := capture.Stop(context.Background(), leaseID, generationID, "screen-track"); err != nil {
		t.Fatalf("stop after ambiguous start failed: %v", err)
	}
	if listCalls != 2 || stopCalls != 1 || len(capture.Active()) != 0 {
		t.Fatalf("lists=%d stops=%d active=%+v", listCalls, stopCalls, capture.Active())
	}
}
