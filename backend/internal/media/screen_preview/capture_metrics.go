package screenpreview

import (
	"context"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"
)

type captureMetrics struct {
	operations metric.Int64Counter
	duration   metric.Float64Histogram
}

func newCaptureMetrics() captureMetrics {
	meter := otel.Meter("boohtacord/screen_preview")
	operations, _ := meter.Int64Counter("boohtacord.screen.preview.capture.operations")
	duration, _ := meter.Float64Histogram("boohtacord.screen.preview.capture.duration", metric.WithUnit("s"),
		metric.WithExplicitBucketBoundaries(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5))
	return captureMetrics{operations: operations, duration: duration}
}

func (metrics captureMetrics) record(ctx context.Context, started time.Time, outcome string) {
	labels := metric.WithAttributes(attribute.String("outcome", outcome))
	metrics.operations.Add(ctx, 1, labels)
	metrics.duration.Record(ctx, time.Since(started).Seconds(), labels)
}
