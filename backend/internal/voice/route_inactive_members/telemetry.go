package routeinactivemembers

import (
	"context"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"
)

func newAFKCounter() metric.Int64Counter {
	counter, _ := otel.Meter("boohtacord/afk_routing").Int64Counter("boohtacord.voice.afk.transitions")
	return counter
}

func recordAFKTransition(ctx context.Context, counter metric.Int64Counter, outcome string) {
	counter.Add(ctx, 1, metric.WithAttributes(attribute.String("outcome", outcome)))
}
