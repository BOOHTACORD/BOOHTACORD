package observedelivery

import (
	"context"
	"errors"
	"testing"
	"time"

	"go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
)

func TestSnapshotExportUnavailableHasOnlyHealth(t *testing.T) {
	reader := metric.NewManualReader()
	provider := metric.NewMeterProvider(metric.WithReader(reader))
	t.Cleanup(func() { _ = provider.Shutdown(context.Background()) })
	registration, err := NewCollector(nil).RegisterExport(provider.Meter("test"))
	if err != nil {
		t.Fatal(err)
	}
	measurements := collectMetrics(t, reader)
	if len(measurements) != 1 {
		t.Fatalf("unavailable snapshot emitted %d metric families", len(measurements))
	}
	up := measurements["boohtacord_notification_observer_up"].Data.(metricdata.Gauge[float64]).DataPoints
	if len(up) != 1 || up[0].Value != 0 || up[0].Attributes.Len() != 0 {
		t.Fatal("unavailable snapshot failed to report bounded health zero")
	}
	if err := registration.Unregister(); err != nil {
		t.Fatal(err)
	}
	if len(collectMetrics(t, reader)) != 0 {
		t.Fatal("unregistered snapshot continued exporting")
	}
}

func TestWorkerExportPreservesNativeBoundsAndHistogram(t *testing.T) {
	reader := metric.NewManualReader()
	provider := metric.NewMeterProvider(metric.WithReader(reader))
	t.Cleanup(func() { _ = provider.Shutdown(context.Background()) })
	runtime := NewRuntime()
	if err := runtime.RegisterExport(provider.Meter("test")); err != nil {
		t.Fatal(err)
	}
	runtime.Tick("plan", nil)
	runtime.Tick("send", errors.New("synthetic sensitive reason"))
	runtime.Tick("unknown-worker", nil)
	now := time.Now()
	runtime.Delay("eligible", now.Add(-time.Second), now)
	runtime.Delay("provider_accepted", now.Add(-2*time.Second), now)
	runtime.Delay("unknown-stage", now.Add(-time.Second), now)
	runtime.Delay("eligible", time.Time{}, now)
	measurements := collectMetrics(t, reader)
	if len(measurements) != 3 {
		t.Fatalf("expected three worker metric families, got %d", len(measurements))
	}
	health := measurements["boohtacord_notification_worker_health"].Data.(metricdata.Gauge[float64]).DataPoints
	if len(health) != 2 {
		t.Fatal("worker enum escaped")
	}
	for _, point := range health {
		worker, ok := point.Attributes.Value("worker")
		expected, known := map[string]float64{"plan": 1, "send": 0}[worker.AsString()]
		if !ok || !known || point.Attributes.Len() != 1 || point.Value != expected {
			t.Fatal("worker health changed")
		}
	}
	duration := measurements["boohtacord_notification_processing_seconds"].Data.(metricdata.Histogram[float64]).DataPoints
	if len(duration) != 2 {
		t.Fatal("latency stage enum or zero due time escaped")
	}
	for _, point := range duration {
		stage, ok := point.Attributes.Value("stage")
		expected, known := map[string]float64{"eligible": 1, "provider_accepted": 2}[stage.AsString()]
		if !ok || !known || point.Attributes.Len() != 1 || point.Count != 1 || len(point.Bounds) != len(processingBuckets) {
			t.Fatal("native histogram shape changed")
		}
		if point.Sum != expected {
			t.Fatal("native latency value changed")
		}
		for i, bound := range processingBuckets {
			if point.Bounds[i] != bound {
				t.Fatal("native histogram bucket changed")
			}
		}
	}
}

func collectMetrics(t *testing.T, reader *metric.ManualReader) map[string]metricdata.Metrics {
	t.Helper()
	var data metricdata.ResourceMetrics
	if err := reader.Collect(t.Context(), &data); err != nil {
		t.Fatal(err)
	}
	metrics := map[string]metricdata.Metrics{}
	for _, scope := range data.ScopeMetrics {
		for _, measurement := range scope.Metrics {
			metrics[measurement.Name] = measurement
		}
	}
	return metrics
}
