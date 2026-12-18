package observedelivery

import (
	"context"
	"errors"

	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"
)

// RegisterExport mirrors the bounded native snapshot over the configured OTLP
// path. The observation health remains available when the snapshot fails.
func (c *Collector) RegisterExport(meter metric.Meter) (metric.Registration, error) {
	up, upErr := meter.Float64ObservableGauge("boohtacord_notification_observer_up")
	queue, queueErr := meter.Float64ObservableGauge("boohtacord_notification_queue")
	age, ageErr := meter.Float64ObservableGauge("boohtacord_notification_oldest_due_seconds", metric.WithUnit("s"))
	enabled, enabledErr := meter.Float64ObservableGauge("boohtacord_notification_sending_enabled")
	active, activeErr := meter.Float64ObservableGauge("boohtacord_notification_active_subscriptions")
	results, resultsErr := meter.Float64ObservableCounter("boohtacord_notification_results_total")
	if err := errors.Join(upErr, queueErr, ageErr, enabledErr, activeErr, resultsErr); err != nil {
		return nil, err
	}
	return meter.RegisterCallback(func(ctx context.Context, observer metric.Observer) error {
		values, err := c.read(ctx)
		if err != nil {
			observer.ObserveFloat64(up, 0)
			return nil
		}
		observer.ObserveFloat64(up, 1)
		for _, value := range values {
			switch value.desc {
			case c.queue:
				observer.ObserveFloat64(queue, value.value, metric.WithAttributes(attribute.String("stage", value.labels[0])))
			case c.age:
				observer.ObserveFloat64(age, value.value)
			case c.enabled:
				observer.ObserveFloat64(enabled, value.value)
			case c.active:
				observer.ObserveFloat64(active, value.value, metric.WithAttributes(attribute.String("transport", value.labels[0])))
			case c.results:
				observer.ObserveFloat64(results, value.value, metric.WithAttributes(
					attribute.String("stage", value.labels[0]), attribute.String("reason", value.labels[1]), attribute.String("transport", value.labels[2]),
				))
			}
		}
		return nil
	}, up, queue, age, enabled, active, results)
}
