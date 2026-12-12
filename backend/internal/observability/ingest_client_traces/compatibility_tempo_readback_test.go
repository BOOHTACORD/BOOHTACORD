//go:build tracing_runtime

package ingestclienttraces

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"testing"
	"time"

	tracepb "go.opentelemetry.io/proto/otlp/trace/v1"
	"google.golang.org/protobuf/encoding/protojson"
)

func readCompatibilityTrace(t *testing.T, client *http.Client, tempo string, traceID, currentID, legacyID []byte) map[string]*tracepb.Span {
	t.Helper()
	payload := compatibilityTracePayload(t, client, tempo+"/api/traces/"+hex.EncodeToString(traceID))
	for _, canary := range []string{"spoof", "secret", "dm.body", "unknown-compatibility-record", "untrusted-fixture-service", "synthetic-token-canary"} {
		if bytes.Contains(payload, []byte(canary)) {
			t.Fatal("Tempo trace contains a synthetic private or rejected marker")
		}
	}
	var stored struct {
		Batches       []json.RawMessage
		ResourceSpans []json.RawMessage
	}
	if err := json.Unmarshal(payload, &stored); err != nil {
		t.Fatal("Tempo response is not a trace document")
	}
	spans := make(map[string]*tracepb.Span)
	for _, encoded := range append(stored.Batches, stored.ResourceSpans...) {
		batch := &tracepb.ResourceSpans{}
		if err := protojson.Unmarshal(encoded, batch); err != nil {
			t.Fatal("cannot decode Tempo OTLP resource")
		}
		service, platform := "", ""
		for _, label := range batch.GetResource().GetAttributes() {
			switch label.GetKey() {
			case "service.name":
				service = label.GetValue().GetStringValue()
			case "client.platform":
				platform = label.GetValue().GetStringValue()
			}
		}
		if service != "boohtacord-web" || platform != "web" {
			t.Fatal("untrusted or missing stored resource attribution")
		}
		for _, scope := range batch.GetScopeSpans() {
			for _, span := range scope.GetSpans() {
				id := string(span.GetSpanId())
				if !bytes.Equal(span.GetTraceId(), traceID) || spans[id] != nil {
					t.Fatal("foreign trace or duplicate span in compatibility receipt")
				}
				spans[id] = span
			}
		}
	}
	if len(spans) != 2 || spans[string(currentID)] == nil || spans[string(legacyID)] == nil {
		t.Fatalf("Tempo returned %d spans; want only the two exact accepted records", len(spans))
	}
	return spans
}

func compatibilityTracePayload(t *testing.T, client *http.Client, endpoint string) []byte {
	t.Helper()
	const maxTrace = 1 << 20
	for deadline := time.Now().Add(30 * time.Second); time.Now().Before(deadline); time.Sleep(500 * time.Millisecond) {
		response, err := client.Get(endpoint)
		if err != nil {
			t.Fatal("requested Tempo fixture is unavailable")
		}
		payload, err := io.ReadAll(io.LimitReader(response.Body, maxTrace+1))
		response.Body.Close()
		if err != nil || len(payload) > maxTrace {
			t.Fatal("invalid or oversized Tempo trace response")
		}
		switch response.StatusCode {
		case http.StatusOK:
			return payload
		case http.StatusNotFound:
		default:
			t.Fatalf("Tempo lookup status %d", response.StatusCode)
		}
	}
	t.Fatal("the accepted trace was not stored before the deadline")
	return nil
}
