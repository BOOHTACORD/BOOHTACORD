//go:build tracing_runtime

package ingestclienttraces

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	tracepb "go.opentelemetry.io/proto/otlp/trace/v1"
	"google.golang.org/protobuf/proto"
	authenticatesession "voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
	correlatesession "voice-platform/backend/internal/observability/correlate_session"
)

func TestRuntimeRnnoiseTelemetryStoredWithoutDeviceDetails(t *testing.T) {
	collector, tempo := privateQA(t, "TRACE_QA_COLLECTOR_URL"), privateQA(t, "TRACE_QA_TEMPO_URL")
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	principal := authenticatesession.Principal{AccountID: "11111111-1111-4111-8111-111111111111", SessionDigest: [32]byte{1}}
	binding := correlatesession.Attributes(principal.AccountID, principal.SessionDigest)[1].Value.AsString()
	now := uint64(time.Now().UnixNano())
	span := &tracepb.Span{TraceId: make([]byte, 16), SpanId: make([]byte, 8), Name: "voice.audio.sample", StartTimeUnixNano: now - 1000, EndTimeUnixNano: now}
	_, _ = rand.Read(span.TraceId)
	_, _ = rand.Read(span.SpanId)
	for _, item := range [][2]string{{"noise.engine", "rnnoise"}, {"noise.status", "fallback"}, {"noise.reason", "overload"}, {"noise.overrun", "yes"}, {"device.id", "synthetic-private-device"}} {
		span.Attributes = append(span.Attributes, flowAttr(item[0], item[1]))
	}
	failed := proto.Clone(span).(*tracepb.Span)
	_, _ = rand.Read(failed.SpanId)
	for _, value := range failed.Attributes {
		if value.Key == "noise.status" {
			value.Value = flowAttr("noise.status", "fallback_failed").Value
		}
	}
	body, _ := proto.Marshal(flowBatch(span, failed))
	request := httptest.NewRequest(http.MethodPost, "/api/v1/telemetry/traces", bytes.NewReader(body))
	request = request.WithContext(sessionapi.WithPrincipal(request.Context(), principal))
	request.Header.Set("Content-Type", "application/x-protobuf")
	request.Header.Set("X-Client-Platform", "web")
	request.Header.Set("X-Telemetry-Session", binding)
	response := httptest.NewRecorder()
	NewHandler(collector+"/v1/traces", "synthetic-QA-only", client).ServeHTTP(response, request)
	if response.Code != 202 || response.Header().Get("X-Telemetry-Accepted") != "2" {
		t.Fatalf("relay status=%d accepted=%s", response.Code, response.Header().Get("X-Telemetry-Accepted"))
	}
	deadline := time.Now().Add(30 * time.Second)
	for time.Now().Before(deadline) {
		fetched, err := client.Get(tempo + "/api/traces/" + hex.EncodeToString(span.TraceId))
		if err == nil {
			stored, _ := io.ReadAll(io.LimitReader(fetched.Body, 1<<20))
			_ = fetched.Body.Close()
			if fetched.StatusCode == 200 {
				for _, required := range []string{"noise.engine", "rnnoise", "noise.status", "fallback", "fallback_failed", "noise.reason", "overload", "noise.overrun"} {
					if !bytes.Contains(stored, []byte(required)) {
						t.Fatalf("stored trace missing %s", required)
					}
				}
				if bytes.Contains(stored, []byte("synthetic-private-device")) {
					t.Fatal("device data leaked")
				}
				return
			}
		}
		time.Sleep(500 * time.Millisecond)
	}
	t.Fatal("RNNoise trace not found in Tempo")
}
