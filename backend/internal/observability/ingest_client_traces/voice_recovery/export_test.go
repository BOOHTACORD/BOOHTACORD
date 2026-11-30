package voicerecovery

import (
	"context"
	"go.opentelemetry.io/otel"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
	common "go.opentelemetry.io/proto/otlp/common/v1"
	"testing"
)

func TestObserveExportsCountsDurationsAndBackoff(t *testing.T) {
	reader := sdkmetric.NewManualReader()
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	otel.SetMeterProvider(provider)
	t.Cleanup(func() { _ = provider.Shutdown(context.Background()) })
	attrs := []*common.KeyValue{
		stringAttr("app.voice.recovery.event", "retry"), stringAttr("app.voice.recovery.reason", "network"),
		numberAttr("app.voice.recovery.attempt", 5), numberAttr("app.voice.recovery.duration_ms", 901000),
		numberAttr("app.voice.recovery.delay_ms", 24000), stringAttr("channel_id", "private"),
	}
	Observe(context.Background(), attrs, "web")
	attrs[0] = stringAttr("app.voice.recovery.event", "success")
	attrs[1] = stringAttr("app.voice.recovery.reason", "none")
	Observe(context.Background(), attrs, "web")
	var result metricdata.ResourceMetrics
	if err := reader.Collect(context.Background(), &result); err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for _, scope := range result.ScopeMetrics {
		for _, m := range scope.Metrics {
			seen[m.Name] = true
			if m.Name == "boohtacord.voice.recovery.duration" {
				h, ok := m.Data.(metricdata.Histogram[float64])
				if !ok || len(h.DataPoints) != 1 || h.DataPoints[0].Sum != 901 || h.DataPoints[0].Attributes.Len() != 3 {
					t.Fatalf("bad duration observation: %v", m.Data)
				}
				bounded := false
				for _, v := range h.DataPoints[0].Bounds {
					if v >= 901 {
						bounded = true
					}
				}
				if !bounded {
					t.Fatal("long recovery has no finite histogram bucket")
				}
			}
		}
	}
	for _, name := range []string{"boohtacord.voice.recovery.events", "boohtacord.voice.recovery.duration", "boohtacord.voice.recovery.attempts", "boohtacord.voice.recovery.backoff"} {
		if !seen[name] {
			t.Fatalf("missing metric %s", name)
		}
	}
}
