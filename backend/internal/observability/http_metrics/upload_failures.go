package httpmetrics

import (
	"context"
	"github.com/prometheus/client_golang/prometheus"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"
)

var uploadFailureReasons = map[string]struct{}{
	"invalid_multipart":    {},
	"too_large":            {},
	"timeout":              {},
	"insufficient_storage": {},
	"target_unavailable":   {},
	"internal":             {},
}

type uploadFailureMetrics struct {
	total  *prometheus.CounterVec
	export metric.Int64Counter
}

func newUploadFailureMetrics() *uploadFailureMetrics {
	export, _ := otel.Meter("voice-platform/upload-metrics").Int64Counter("voice_platform_upload_failures_total")
	return &uploadFailureMetrics{export: export, total: prometheus.NewCounterVec(prometheus.CounterOpts{
		Name: "voice_platform_upload_failures_total",
		Help: "Attachment upload failures by bounded outcome.",
	}, []string{"reason"})}
}

func (metrics *uploadFailureMetrics) Observe(reason string) {
	if _, ok := uploadFailureReasons[reason]; !ok {
		reason = "internal"
	}
	metrics.total.WithLabelValues(reason).Inc()
	metrics.export.Add(context.Background(), 1, metric.WithAttributes(attribute.String("reason", reason)))
}

func (recorder *Recorder) UploadFailed(reason string) { recorder.uploadFailures.Observe(reason) }
