package app

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	collect "go.opentelemetry.io/proto/otlp/collector/metrics/v1"
	"google.golang.org/protobuf/proto"

	"voice-platform/backend/internal/app/lifecycle"
	runtimeconfig "voice-platform/backend/internal/config/runtime"
	"voice-platform/backend/internal/database/pool"
)

func TestRuntimeObservabilityExportsIdleRosterCounters(t *testing.T) {
	received := make(chan []byte, 4)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		data, _ := io.ReadAll(io.LimitReader(r.Body, 2<<20))
		select {
		case received <- data:
		default:
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()
	t.Setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "")
	t.Setenv("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT", "")
	t.Setenv("OTEL_EXPORTER_OTLP_METRICS_ENDPOINT", server.URL)
	t.Setenv("OTEL_EXPORTER_OTLP_PROTOCOL", "http/protobuf")
	t.Setenv("OTEL_INGEST_AUTH", "")
	t.Setenv("OTEL_SDK_DISABLED", "false")
	previous := otel.GetMeterProvider()
	defer otel.SetMeterProvider(previous)

	values := map[string]string{
		"PUBLIC_ORIGIN": "https://example.test", "ATTACHMENTS_DIRECTORY": t.TempDir(),
		"SCREEN_PREVIEW_DIRECTORY": t.TempDir(), "LIVEKIT_PUBLIC_WS_URL": "wss://example.test",
		"LIVEKIT_PRIVATE_HTTP_URL": "http://livekit:7880", "LIVEKIT_API_KEY": "test-key",
		"LIVEKIT_API_SECRET": "test-secret",
	}
	config, err := runtimeconfig.Load(func(key string) string { return values[key] })
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	resources := &lifecycle.Stack{}
	defer resources.Close(context.Background())
	// The production startup opens its database with pool metrics before telemetry.
	poolMetrics := pool.NewMetrics()
	if _, err := configureObservability(ctx, config, poolMetrics, resources); err != nil {
		t.Fatal(err)
	}
	provider, ok := otel.GetMeterProvider().(*sdkmetric.MeterProvider)
	if !ok {
		t.Fatal("configured metric provider unavailable")
	}
	if err := provider.ForceFlush(ctx); err != nil {
		t.Fatal(err)
	}
	var raw []byte
	select {
	case raw = <-received:
	case <-ctx.Done():
		t.Fatal("initial metrics were not exported")
	}
	var request collect.ExportMetricsServiceRequest
	if err := proto.Unmarshal(raw, &request); err != nil {
		t.Fatal(err)
	}
	got := make(map[string]map[string]int64)
	for _, resource := range request.ResourceMetrics {
		for _, scope := range resource.ScopeMetrics {
			for _, metric := range scope.Metrics {
				if metric.GetSum() == nil {
					continue
				}
				name := metric.GetName()
				got[name] = map[string]int64{}
				for _, point := range metric.GetSum().DataPoints {
					outcome := ""
					for _, attr := range point.Attributes {
						if attr.Key == "outcome" {
							outcome = attr.Value.GetStringValue()
						}
					}
					got[name][outcome] = point.GetAsInt()
				}
			}
		}
	}
	expected := map[string]map[string]int64{
		"voice_platform_voice_roster_ws_initial_total":  {"success": 0, "failure": 0, "unavailable": 0},
		"voice_platform_voice_roster_ws_delivery_total": {"success": 0, "failure": 0, "unavailable": 0},
		"voice_platform_voice_roster_ws_refresh_total":  {"success": 0, "failure": 0},
		"voice_platform_voice_roster_ws_subscribers":    {"": 0},
	}
	for name, want := range expected {
		if !reflect.DeepEqual(got[name], want) {
			t.Errorf("%s = %v, want %v", name, got[name], want)
		}
	}
}
