package voicerecovery

import (
	"context"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"
	common "go.opentelemetry.io/proto/otlp/common/v1"
)

var counter, _ = otel.Meter("boohtacord/voice-recovery").Int64Counter("boohtacord.voice.recovery.events")
var duration, _ = otel.Meter("boohtacord/voice-recovery").Float64Histogram("boohtacord.voice.recovery.duration", metric.WithUnit("s"), metric.WithExplicitBucketBoundaries(1, 5, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 21600, 86400, 604800))
var attempts, _ = otel.Meter("boohtacord/voice-recovery").Int64Histogram("boohtacord.voice.recovery.attempts", metric.WithExplicitBucketBoundaries(1, 2, 3, 5, 10, 20, 50, 100, 500, 1000, 10000))
var delay, _ = otel.Meter("boohtacord/voice-recovery").Float64Histogram("boohtacord.voice.recovery.backoff", metric.WithUnit("s"), metric.WithExplicitBucketBoundaries(0.8, 1, 2, 4, 8, 16, 24, 30, 36))

type Sample struct {
	Platform, Event, Reason      string
	Attempt, DurationMs, DelayMs int64
}

func Extract(input []*common.KeyValue, platform string) (Sample, bool) {
	if !map[string]bool{"web": true, "android": true, "ios": true, "windows": true, "macos": true}[platform] {
		return Sample{}, false
	}
	attrs := Clean(input, platform)
	if len(attrs) != 6 {
		return Sample{}, false
	}
	return Sample{Platform: platform, Event: attrs[1].Value.GetStringValue(), Reason: attrs[2].Value.GetStringValue(), Attempt: attrs[3].Value.GetIntValue(), DurationMs: attrs[4].Value.GetIntValue(), DelayMs: attrs[5].Value.GetIntValue()}, true
}

// Metrics are best-effort client observations, not a census of all sessions.
func Observe(ctx context.Context, input []*common.KeyValue, platform string) {
	s, ok := Extract(input, platform)
	if !ok {
		return
	}
	labels := metric.WithAttributes(attribute.String("platform", s.Platform), attribute.String("event", s.Event), attribute.String("reason", s.Reason))
	counter.Add(ctx, 1, labels)
	if s.Event == "retry" {
		delay.Record(ctx, float64(s.DelayMs)/1000, labels)
	}
	if s.Event == "success" || s.Event == "cancel" || s.Event == "terminal" {
		duration.Record(ctx, float64(s.DurationMs)/1000, labels)
		attempts.Record(ctx, s.Attempt, labels)
	}
}
