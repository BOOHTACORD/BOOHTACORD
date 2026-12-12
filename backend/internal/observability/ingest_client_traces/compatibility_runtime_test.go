//go:build tracing_runtime

package ingestclienttraces

import (
	"bytes"
	"crypto/rand"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	collectortrace "go.opentelemetry.io/proto/otlp/collector/trace/v1"
	commonpb "go.opentelemetry.io/proto/otlp/common/v1"
	resourcepb "go.opentelemetry.io/proto/otlp/resource/v1"
	tracepb "go.opentelemetry.io/proto/otlp/trace/v1"
	"google.golang.org/protobuf/proto"

	authenticatesession "voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
	correlatesession "voice-platform/backend/internal/observability/correlate_session"
)

func TestRuntimeRelayWebCompatibilityStoresSanitizedV1AndLegacyInTempo(t *testing.T) {
	collector, tempo := privateQA(t, "TRACE_QA_COLLECTOR_URL"), privateQA(t, "TRACE_QA_TEMPO_URL")
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	principal := authenticatesession.Principal{AccountID: "11111111-1111-4111-8111-111111111111", SessionDigest: [32]byte{1}}
	binding := correlatesession.Attributes(principal.AccountID, principal.SessionDigest)[1].Value.AsString()
	traceID := make([]byte, 16)
	_, _ = rand.Read(traceID)
	compat := func(version int, name string) *tracepb.Span {
		span := flowSpan()
		id := make([]byte, 8)
		_, _ = rand.Read(id)
		span.TraceId, span.SpanId, span.Name = traceID, id, name
		kept := []*commonpb.KeyValue{}
		for _, attr := range span.Attributes {
			switch {
			case attr.Key == "session.id":
				attr.Value = flowAttr("session.id", binding).Value
			case attr.Key == "app.schema.version" && version == 0:
				continue
			case attr.Key == "app.schema.version":
				attr.Value = &commonpb.AnyValue{Value: &commonpb.AnyValue_IntValue{IntValue: int64(version)}}
			}
			kept = append(kept, attr)
		}
		span.Attributes = kept
		return span
	}
	current, legacy := compat(1, "screen.view"), compat(0, "screen.view")
	batch := flowBatch(current, legacy, compat(2, "screen.view"), compat(1, "unknown-compatibility-record"))
	batch.ResourceSpans[0].Resource = &resourcepb.Resource{Attributes: []*commonpb.KeyValue{
		flowAttr("service.name", "untrusted-fixture-service"), flowAttr("token", "synthetic-token-canary"),
	}}
	body, err := proto.Marshal(batch)
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPost, "/api/v1/telemetry/traces", bytes.NewReader(body))
	request = request.WithContext(sessionapi.WithPrincipal(request.Context(), principal))
	request.Header.Set("Content-Type", "application/x-protobuf")
	request.Header.Set("X-Client-Platform", "web")
	request.Header.Set("X-Telemetry-Session", binding)
	response := httptest.NewRecorder()
	NewHandler(collector+"/v1/traces", "synthetic-QA-only", client).ServeHTTP(response, request)
	if response.Code != 202 || response.Header().Get("X-Telemetry-Accepted") != "2" || response.Header().Get("X-Telemetry-Rejected") != "2" {
		t.Fatalf("compatibility relay status=%d accepted=%s rejected=%s", response.Code, response.Header().Get("X-Telemetry-Accepted"), response.Header().Get("X-Telemetry-Rejected"))
	}
	receipt := &collectortrace.ExportTraceServiceResponse{}
	if err := proto.Unmarshal(response.Body.Bytes(), receipt); err != nil || receipt.GetPartialSuccess().GetRejectedSpans() != 2 {
		t.Fatal("mixed relay did not return the exact partial-success envelope")
	}
	spans := readCompatibilityTrace(t, client, tempo, traceID, current.SpanId, legacy.SpanId)
	storedCurrent := spans[string(current.SpanId)]
	if spanField(storedCurrent, "user.id") != principal.AccountID || spanField(storedCurrent, "session.id") != binding ||
		spanField(storedCurrent, "app.provenance") != "client_observed" || spanField(storedCurrent, "app.schema.version") != int64(1) {
		t.Fatal("current stored span lacks authenticated attribution or exact v1 provenance")
	}
	storedLegacy := spans[string(legacy.SpanId)]
	if versioned(storedLegacy) || spanField(storedLegacy, "user.id") != nil || spanField(storedLegacy, "session.id") != nil {
		t.Fatal("legacy span acquired current-format identity or version metadata")
	}
	t.Log("mixed Web relay: HTTP 202, accepted=2 rejected=2; exact current and legacy spans stored, no dropped IDs or synthetic private contents")
}
