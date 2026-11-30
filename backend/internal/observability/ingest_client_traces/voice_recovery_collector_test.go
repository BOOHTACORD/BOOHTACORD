//go:build tracing_runtime

package ingestclienttraces

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetrichttp"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
	common "go.opentelemetry.io/proto/otlp/common/v1"
	trace "go.opentelemetry.io/proto/otlp/trace/v1"
	"google.golang.org/protobuf/proto"
	authenticatesession "voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
)

func TestRuntimeRecoveryRelayAndCollector(t *testing.T) {
	collector, tempo := privateQA(t, "TRACE_QA_COLLECTOR_URL"), privateQA(t, "TRACE_QA_TEMPO_URL")
	prometheus := privateQA(t, "TRACE_QA_COLLECTOR_METRICS_URL")
	ctx, cancel := context.WithTimeout(context.Background(), 35*time.Second)
	defer cancel()
	exporter, err := otlpmetrichttp.New(ctx, otlpmetrichttp.WithEndpointURL(collector+"/v1/metrics"), otlpmetrichttp.WithInsecure())
	if err != nil {
		t.Fatal(err)
	}
	defer exporter.Shutdown(context.Background())
	reader := sdkmetric.NewManualReader()
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	otel.SetMeterProvider(provider)
	defer provider.Shutdown(context.Background())
	now := uint64(time.Now().UnixNano())
	span := &trace.Span{Name: "voice.reconnect", TraceId: make([]byte, 16), SpanId: make([]byte, 8), StartTimeUnixNano: now - 1000, EndTimeUnixNano: now}
	if _, err = rand.Read(span.TraceId); err != nil {
		t.Fatal(err)
	}
	if _, err = rand.Read(span.SpanId); err != nil {
		t.Fatal(err)
	}
	str := func(k, v string) *common.KeyValue {
		return &common.KeyValue{Key: k, Value: &common.AnyValue{Value: &common.AnyValue_StringValue{StringValue: v}}}
	}
	num := func(k string, v int64) *common.KeyValue {
		return &common.KeyValue{Key: k, Value: &common.AnyValue{Value: &common.AnyValue_IntValue{IntValue: v}}}
	}
	span.Attributes = []*common.KeyValue{str("app.voice.recovery.event", "retry"), str("app.voice.recovery.reason", "network"), num("app.voice.recovery.attempt", 7), num("app.voice.recovery.duration_ms", 901000), num("app.voice.recovery.delay_ms", 30000), str("channel_id", "private-channel-sentinel"), str("token", "private-token-sentinel")}
	raw, _ := proto.Marshal(traceRequest(span))
	req := httptest.NewRequest(http.MethodPost, "/api/v1/telemetry/traces", bytes.NewReader(raw))
	req = req.WithContext(sessionapi.WithPrincipal(req.Context(), authenticatesession.Principal{AccountID: "11111111-1111-4111-8111-111111111111", SessionDigest: [32]byte{1}}))
	req.Header.Set("Content-Type", "application/x-protobuf")
	req.Header.Set("X-Client-Platform", "web")
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	response := httptest.NewRecorder()
	NewHandler(collector+"/v1/traces", "synthetic-QA-only", client).ServeHTTP(response, req)
	if response.Code != http.StatusAccepted || response.Header().Get("X-Telemetry-Accepted") != "1" {
		t.Fatalf("relay status %d", response.Code)
	}
	var metrics metricdata.ResourceMetrics
	if err = reader.Collect(ctx, &metrics); err != nil {
		t.Fatal(err)
	}
	if err = exporter.Export(ctx, &metrics); err != nil {
		t.Fatal(err)
	}
	traceID := hex.EncodeToString(span.TraceId)
	foundTrace, foundMetrics := false, false
	for ctx.Err() == nil && (!foundTrace || !foundMetrics) {
		if r, err := client.Get(tempo + "/api/traces/" + traceID); err == nil {
			body, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
			r.Body.Close()
			if r.StatusCode == 200 {
				for _, required := range []string{"app.voice.recovery.event", "app.voice.recovery.duration_ms", "app.voice.recovery.delay_ms"} {
					if !bytes.Contains(body, []byte(required)) {
						t.Fatalf("stored trace missing %s", required)
					}
				}
				if bytes.Contains(body, []byte("private-channel-sentinel")) || bytes.Contains(body, []byte("private-token-sentinel")) {
					t.Fatal("stored trace leaked private data")
				}
				foundTrace = true
			}
		}
		if r, err := client.Get(prometheus + "/metrics"); err == nil {
			body, _ := io.ReadAll(io.LimitReader(r.Body, 2<<20))
			r.Body.Close()
			text := string(body)
			if strings.Contains(text, "boohtacord_voice_recovery_events_total") && strings.Contains(text, "boohtacord_voice_recovery_backoff_seconds_bucket") {
				for _, line := range strings.Split(text, "\n") {
					if strings.HasPrefix(line, "boohtacord_voice_recovery_") && (strings.Contains(line, "channel_id") || strings.Contains(line, "token") || strings.Contains(line, "user_id")) {
						t.Fatal("private metric label")
					}
				}
				foundMetrics = true
			}
		}
		if !foundTrace || !foundMetrics {
			time.Sleep(250 * time.Millisecond)
		}
	}
	if !foundTrace || !foundMetrics {
		t.Fatalf("stored trace=%v metrics=%v", foundTrace, foundMetrics)
	}
}
