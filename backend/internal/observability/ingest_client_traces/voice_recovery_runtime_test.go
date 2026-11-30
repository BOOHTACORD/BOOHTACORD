package ingestclienttraces

import (
	"bytes"
	"context"
	"go.opentelemetry.io/otel"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
	common "go.opentelemetry.io/proto/otlp/common/v1"
	trace "go.opentelemetry.io/proto/otlp/trace/v1"
	"google.golang.org/protobuf/proto"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestRecoveryRelayOnlyCountsCollectorAcceptedObservations(t *testing.T) {
	reader := sdkmetric.NewManualReader()
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	otel.SetMeterProvider(provider)
	defer provider.Shutdown(context.Background())
	status := http.StatusOK
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status) }))
	defer upstream.Close()
	now := uint64(time.Now().UnixNano())
	str := func(k, v string) *common.KeyValue {
		return &common.KeyValue{Key: k, Value: &common.AnyValue{Value: &common.AnyValue_StringValue{StringValue: v}}}
	}
	num := func(k string, v int64) *common.KeyValue {
		return &common.KeyValue{Key: k, Value: &common.AnyValue{Value: &common.AnyValue_IntValue{IntValue: v}}}
	}
	span := &trace.Span{Name: "voice.reconnect", TraceId: bytes.Repeat([]byte{1}, 16), SpanId: bytes.Repeat([]byte{2}, 8), StartTimeUnixNano: now - 1000, EndTimeUnixNano: now,
		Attributes: []*common.KeyValue{str("app.voice.recovery.event", "retry"), str("app.voice.recovery.reason", "network"), num("app.voice.recovery.attempt", 2), num("app.voice.recovery.duration_ms", 901000), num("app.voice.recovery.delay_ms", 30000), str("channel_id", "private")}}
	data, _ := proto.Marshal(traceRequest(span))
	handler := NewHandler(upstream.URL, "Basic local-test", upstream.Client())
	for _, expected := range []int{http.StatusAccepted, http.StatusServiceUnavailable} {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/telemetry/traces", bytes.NewReader(data))
		req.Header.Set("Content-Type", "application/x-protobuf")
		req.Header.Set("X-Client-Platform", "web")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, req)
		if response.Code != expected {
			t.Fatalf("got %d, expected %d", response.Code, expected)
		}
		status = http.StatusInternalServerError
	}
	var out metricdata.ResourceMetrics
	if err := reader.Collect(context.Background(), &out); err != nil {
		t.Fatal(err)
	}
	var count int64
	for _, scope := range out.ScopeMetrics {
		for _, m := range scope.Metrics {
			if m.Name != "boohtacord.voice.recovery.events" {
				continue
			}
			sum := m.Data.(metricdata.Sum[int64])
			for _, point := range sum.DataPoints {
				count += point.Value
				if point.Attributes.Len() != 3 {
					t.Fatal("unexpected metric dimensions")
				}
			}
		}
	}
	if count != 1 {
		t.Fatalf("expected one accepted observation, got %d", count)
	}
}
