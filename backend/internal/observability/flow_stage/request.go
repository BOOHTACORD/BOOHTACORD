package flowstage

import (
	"context"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/trace"
	bindflow "voice-platform/backend/internal/observability/bind_flow"
)

// BeginRequest records the validated client claims of this HTTP request on its stage.
func BeginRequest(ctx context.Context, name, stage string, options ...trace.SpanStartOption) (context.Context, trace.Span) {
	ctx, span := Begin(ctx, name, stage, options...)
	platform, version := bindflow.ClientClaims(ctx)
	if platform != "" {
		span.SetAttributes(attribute.String("client.platform", platform))
	}
	if version != "" {
		span.SetAttributes(attribute.String("app.client.version", version))
	}
	return ctx, span
}
