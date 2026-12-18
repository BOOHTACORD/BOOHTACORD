package observedelivery

import (
	"context"
	"errors"

	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"
)

type runtimeExports struct {
	health, tick metric.Float64Gauge
	latency      metric.Float64Histogram
}

// RegisterExport is called before the notification workers are started.
func (r *Runtime) RegisterExport(meter metric.Meter) error {
	health, healthErr := meter.Float64Gauge("boohtacord_notification_worker_health")
	tick, tickErr := meter.Float64Gauge("boohtacord_notification_worker_tick_timestamp_seconds", metric.WithUnit("s"))
	latency, latencyErr := meter.Float64Histogram("boohtacord_notification_processing_seconds", metric.WithUnit("s"), metric.WithExplicitBucketBoundaries(processingBuckets...))
	if err := errors.Join(healthErr, tickErr, latencyErr); err != nil {
		return err
	}
	r.export = &runtimeExports{health: health, tick: tick, latency: latency}
	return nil
}

func (e *runtimeExports) observeTick(worker string, health, timestamp float64) {
	labels := metric.WithAttributes(attribute.String("worker", worker))
	e.health.Record(context.Background(), health, labels)
	e.tick.Record(context.Background(), timestamp, labels)
}

func (e *runtimeExports) observeDelay(stage string, seconds float64) {
	e.latency.Record(context.Background(), seconds, metric.WithAttributes(attribute.String("stage", stage)))
}
