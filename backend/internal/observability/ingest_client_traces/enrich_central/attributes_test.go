package enrichcentral

import (
	collector "go.opentelemetry.io/proto/otlp/collector/trace/v1"
	resource "go.opentelemetry.io/proto/otlp/resource/v1"
	trace "go.opentelemetry.io/proto/otlp/trace/v1"
	"testing"
	centralexport "voice-platform/backend/internal/observability/central_export"
	identity "voice-platform/backend/internal/observability/installation"
)

func TestApplyAddsInstallationButNotServiceInstance(t *testing.T) {
	id, err := identity.New()
	if err != nil {
		t.Fatal(err)
	}
	runtime := centralexport.New(id, nil, nil)
	batch := &collector.ExportTraceServiceRequest{ResourceSpans: []*trace.ResourceSpans{{Resource: &resource.Resource{}}}}
	Apply(batch, runtime)
	keys := map[string]string{}
	for _, attr := range batch.ResourceSpans[0].Resource.Attributes {
		keys[attr.Key] = attr.Value.GetStringValue()
	}
	if keys["boohtacord.installation.id"] != id.ID || keys["service.namespace"] != "boohtacord" {
		t.Fatalf("missing expected attributes: %v", keys)
	}
	if _, ok := keys["service.instance.id"]; ok {
		t.Fatal("instance identifier leaked")
	}
}
