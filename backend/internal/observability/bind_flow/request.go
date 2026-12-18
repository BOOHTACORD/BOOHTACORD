package bindflow

import (
	"context"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/trace"
	"net/http"
	"strconv"
	contract "voice-platform/backend/internal/observability/flow_contract"
)

type key struct{}
type clientClaimsKey struct{}
type clientClaims struct{ platform, version string }
type Context struct {
	VisitID, FlowID, Name, MediaID string
	Attempt                        int
}

func From(ctx context.Context) (Context, bool) { v, ok := ctx.Value(key{}).(Context); return v, ok }
func Bind(ctx context.Context, header http.Header, sessionID string) context.Context {
	if header.Get("X-Telemetry-Session") != sessionID || !contract.ValidID(sessionID) {
		return ctx
	}
	ctx = bindHTTPClient(ctx, header)
	visit, flow, name := header.Get("X-App-Visit"), header.Get("X-App-Flow"), header.Get("X-App-Flow-Name")
	attempt, err := strconv.Atoi(header.Get("X-App-Attempt"))
	if !contract.ValidID(visit) || !contract.ValidID(flow) || !contract.Valid("app.flow.name", name) || err != nil || !contract.Valid("app.flow.attempt", attempt) {
		return ctx
	}
	media := header.Get("X-App-Media-Session")
	if !contract.ValidID(media) {
		media = ""
	}
	value := Context{visit, flow, name, media, attempt}
	trace.SpanFromContext(ctx).SetAttributes(value.Attributes()...)
	return context.WithValue(ctx, key{}, value)
}
func (value Context) Attributes() []attribute.KeyValue {
	attrs := []attribute.KeyValue{attribute.Int("app.schema.version", 1), attribute.String("app.visit.id", value.VisitID),
		attribute.String("app.flow.id", value.FlowID), attribute.String("app.flow.name", value.Name),
		attribute.Int("app.flow.attempt", value.Attempt), attribute.String("app.provenance", "server_confirmed")}
	if value.MediaID != "" {
		attrs = append(attrs, attribute.String("app.media.session.id", value.MediaID))
	}
	return attrs
}

// Client claims are diagnostic only. The caller has already authenticated the
// session and checked its binding; duplicate headers are ambiguous and omitted.
func bindHTTPClient(ctx context.Context, header http.Header) context.Context {
	if len(header.Values("X-Telemetry-Session")) != 1 {
		return ctx
	}
	span := trace.SpanFromContext(ctx)
	var claims clientClaims
	if values := header.Values("X-Client-Platform"); len(values) == 1 && contract.ValidClientPlatform(values[0]) {
		claims.platform = values[0]
		span.SetAttributes(attribute.String("client.platform", claims.platform))
	}
	if values := header.Values("X-Client-Version"); len(values) == 1 && contract.ValidClientReleaseVersion(values[0]) {
		claims.version = values[0]
		span.SetAttributes(attribute.String("app.client.version", claims.version))
	}
	return context.WithValue(ctx, clientClaimsKey{}, claims)
}

// ClientClaims exposes the bounded diagnostic claims bound to this request.
func ClientClaims(ctx context.Context) (platform, version string) {
	claims, _ := ctx.Value(clientClaimsKey{}).(clientClaims)
	return claims.platform, claims.version
}
