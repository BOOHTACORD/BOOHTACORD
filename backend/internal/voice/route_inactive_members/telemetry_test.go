package routeinactivemembers

import (
	"context"
	"testing"

	"go.opentelemetry.io/otel"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
)

func afkMetricReader(t *testing.T) *sdkmetric.ManualReader {
	t.Helper()
	reader := sdkmetric.NewManualReader()
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	previous := otel.GetMeterProvider()
	otel.SetMeterProvider(provider)
	t.Cleanup(func() { otel.SetMeterProvider(previous); _ = provider.Shutdown(context.Background()) })
	return reader
}

func assertAFKMetric(t *testing.T, reader *sdkmetric.ManualReader, outcome string, want int64) {
	t.Helper()
	var resource metricdata.ResourceMetrics
	if err := reader.Collect(context.Background(), &resource); err != nil {
		t.Fatal(err)
	}
	var count int64
	for _, scope := range resource.ScopeMetrics {
		for _, metric := range scope.Metrics {
			if metric.Name != "boohtacord.voice.afk.transitions" {
				continue
			}
			sum, ok := metric.Data.(metricdata.Sum[int64])
			if !ok {
				t.Fatalf("unexpected metric type %T", metric.Data)
			}
			for _, point := range sum.DataPoints {
				if point.Attributes.Len() != 1 {
					t.Fatal("AFK metric must have only a bounded outcome")
				}
				value, ok := point.Attributes.Value("outcome")
				if !ok || (value.AsString() != "lease_revoked" && value.AsString() != "error") {
					t.Fatalf("unexpected outcome: %v", value)
				}
				if value.AsString() == outcome {
					count += point.Value
				}
			}
		}
	}
	if count != want {
		t.Fatalf("%s count=%d, want %d", outcome, count, want)
	}
}
