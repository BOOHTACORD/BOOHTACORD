package httpmetrics

import (
	"context"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"
)

func (recorder *Recorder) ObserveVoiceSFURevocation(confirmed, pending int, failed bool) {
	if confirmed > 0 {
		recorder.voiceSFURevocations.WithLabelValues("confirmed").Add(float64(confirmed))
		recorder.voiceSFURevocationsExport.Add(context.Background(), int64(confirmed), metric.WithAttributes(attribute.String("outcome", "confirmed")))
	}
	if pending > 0 {
		recorder.voiceSFURevocations.WithLabelValues("pending").Add(float64(pending))
		recorder.voiceSFURevocationsExport.Add(context.Background(), int64(pending), metric.WithAttributes(attribute.String("outcome", "pending")))
	}
	if failed {
		recorder.voiceSFURevocations.WithLabelValues("failed").Inc()
		recorder.voiceSFURevocationsExport.Add(context.Background(), 1, metric.WithAttributes(attribute.String("outcome", "failed")))
	}
}
