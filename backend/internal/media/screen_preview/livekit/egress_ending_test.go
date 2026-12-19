package screenpreviewlivekit

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/livekit/protocol/livekit"
)

func TestEndingEgressWaitsWithoutRepeatedStop(t *testing.T) {
	calls := 0
	transport := roundTripFunc(func(request *http.Request) (*http.Response, error) {
		if request.URL.Path != "/twirp/livekit.Egress/ListEgress" {
			return nil, fmt.Errorf("ending job must not be stopped again")
		}
		calls++
		return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": []string{"application/json"}},
			Body: io.NopCloser(strings.NewReader(`{"items":[{"egress_id":"EG_ending","status":"EGRESS_COMPLETE"}]}`)), Request: request}, nil
	})
	capture := &Capturer{}
	service := livekit.NewEgressJSONClient("http://livekit.test", &http.Client{Transport: transport})
	job := &livekit.EgressInfo{EgressId: "EG_ending", Status: livekit.EgressStatus_EGRESS_ENDING}
	if err := capture.stopEgressAndWait(context.Background(), service, job); err != nil || calls != 1 {
		t.Fatalf("terminal evidence calls=%d err=%v", calls, err)
	}
}
