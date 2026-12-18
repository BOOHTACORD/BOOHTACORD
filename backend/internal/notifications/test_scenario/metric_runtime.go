package testscenario

import (
	"context"
	"encoding/hex"
	"net/url"
	"os"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	startmetrics "voice-platform/backend/internal/observability/start_metrics"
)

// MetricRuntime starts the actual private exporter against the explicitly owned
// loopback collector. Create the database fixture before starting this provider.
func MetricRuntime(t *testing.T) func() {
	t.Helper()
	if os.Getenv("TRACE_QA_NOTIFICATION_RUNTIME") != "1" {
		t.Skip("explicit isolated notification runtime required")
	}
	endpoint, err := url.Parse(os.Getenv("TRACE_QA_COLLECTOR_URL"))
	if err != nil || endpoint.Scheme != "http" || endpoint.Hostname() != "127.0.0.1" || endpoint.Port() == "" || endpoint.User != nil || endpoint.Path != "" || endpoint.RawQuery != "" || endpoint.Fragment != "" {
		t.Fatal("owned loopback Collector required")
	}
	if version, err := hex.DecodeString(os.Getenv("APP_VERSION")); err != nil || len(version) != 20 {
		t.Fatal("exact QA source version required")
	}
	t.Setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "")
	t.Setenv("OTEL_EXPORTER_OTLP_METRICS_ENDPOINT", endpoint.String()+"/v1/metrics")
	t.Setenv("OTEL_INGEST_AUTH", "")
	prior := otel.GetMeterProvider()
	stop, err := startmetrics.Start(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		defer otel.SetMeterProvider(prior)
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := stop(shutdown); err != nil {
			t.Error(err)
		}
	})
	flush, ok := otel.GetMeterProvider().(interface{ ForceFlush(context.Context) error })
	if !ok {
		t.Fatal("actual metric provider not installed")
	}
	return func() {
		t.Helper()
		ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
		defer cancel()
		if err := flush.ForceFlush(ctx); err != nil {
			t.Fatal("metric exporter failed", err)
		}
	}
}
