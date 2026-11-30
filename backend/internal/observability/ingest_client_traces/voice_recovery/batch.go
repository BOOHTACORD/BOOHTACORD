package voicerecovery

import (
	"context"
	collector "go.opentelemetry.io/proto/otlp/collector/trace/v1"
)

// ObserveBatch is called only after the collector accepts the whole batch.
func ObserveBatch(ctx context.Context, batch *collector.ExportTraceServiceRequest, platform string) {
	if batch == nil {
		return
	}
	for _, resource := range batch.ResourceSpans {
		if resource == nil {
			continue
		}
		for _, scope := range resource.ScopeSpans {
			if scope == nil {
				continue
			}
			for _, span := range scope.Spans {
				if span != nil && span.Name == "voice.reconnect" {
					Observe(ctx, span.Attributes, platform)
				}
			}
		}
	}
}
