package screentelemetryrelay

import (
	"context"
	"errors"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"
)

type relayMetrics struct {
	operations metric.Int64Counter
	duration   metric.Float64Histogram
}

func newRelayMetrics() relayMetrics {
	meter := otel.Meter("boohtacord/screen_telemetry_relay")
	operations, _ := meter.Int64Counter("boohtacord.screen.telemetry.relay.operations")
	duration, _ := meter.Float64Histogram("boohtacord.screen.telemetry.relay.duration", metric.WithUnit("s"),
		metric.WithExplicitBucketBoundaries(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5))
	return relayMetrics{operations: operations, duration: duration}
}

func (metrics relayMetrics) record(ctx context.Context, started time.Time, outcome string, err error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err != nil {
		switch {
		case errors.Is(err, ErrInvalid):
			outcome = "invalid"
		case errors.Is(err, ErrDenied):
			outcome = "denied"
		case errors.Is(err, ErrStale):
			outcome = "stale"
		case errors.Is(err, ErrRateLimited):
			outcome = "rate_limited"
		case errors.Is(err, ErrCapacity):
			outcome = "capacity"
		default:
			outcome = "unavailable"
		}
	}
	labels := metric.WithAttributes(attribute.String("outcome", outcome))
	metrics.operations.Add(ctx, 1, labels)
	metrics.duration.Record(ctx, time.Since(started).Seconds(), labels)
}
