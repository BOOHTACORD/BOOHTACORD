package enrichcentral

import (
	collector "go.opentelemetry.io/proto/otlp/collector/trace/v1"
	common "go.opentelemetry.io/proto/otlp/common/v1"
	centralexport "voice-platform/backend/internal/observability/central_export"
)

func Apply(clean *collector.ExportTraceServiceRequest, central *centralexport.Runtime) {
	for _, resource := range clean.ResourceSpans {
		for _, attr := range central.Attributes() {
			if string(attr.Key) != "service.instance.id" {
				resource.Resource.Attributes = append(resource.Resource.Attributes, &common.KeyValue{Key: string(attr.Key), Value: &common.AnyValue{Value: &common.AnyValue_StringValue{StringValue: attr.Value.AsString()}}})
			}
		}
	}
}
