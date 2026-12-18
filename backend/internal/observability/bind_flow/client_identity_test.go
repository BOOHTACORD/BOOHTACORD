package bindflow

import (
	"net/http"
	"testing"

	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
)

func TestClientIdentityRequiresCurrentUnambiguousSessionBinding(t *testing.T) {
	const session = "11111111111111111111111111111111"
	const foreign = "22222222222222222222222222222222"
	cases := []struct {
		name, actual               string
		binding, platform, version []string
		wantPlatform, wantVersion  string
	}{
		{"web", session, []string{session}, []string{"web"}, []string{"1.0.61"}, "web", "1.0.61"},
		{"windows", session, []string{session}, []string{"windows"}, []string{"1.0.61+97"}, "windows", "1.0.61+97"},
		{"macos", session, []string{session}, []string{"macos"}, []string{"1.0.61"}, "macos", "1.0.61"},
		{"android", session, []string{session}, []string{"android"}, []string{"1.0.61"}, "android", "1.0.61"},
		{"ios", session, []string{session}, []string{"ios"}, []string{"1.0.61"}, "ios", "1.0.61"},
		{"legacy", session, []string{session}, nil, nil, "", ""},
		{"missing binding", session, nil, []string{"web"}, []string{"1.0.61"}, "", ""},
		{"foreign binding", session, []string{foreign}, []string{"web"}, []string{"1.0.61"}, "", ""},
		{"invalid actual binding", "private-cookie", []string{"private-cookie"}, []string{"web"}, []string{"1.0.61"}, "", ""},
		{"ambiguous binding", session, []string{session, foreign}, []string{"web"}, []string{"1.0.61"}, "", ""},
		{"unbounded claims", session, []string{session}, []string{"private-device-label"}, []string{"private-token"}, "", ""},
		{"ambiguous platform", session, []string{session}, []string{"web", "ios"}, []string{"1.0.61"}, "", "1.0.61"},
		{"ambiguous version", session, []string{session}, []string{"web"}, []string{"1.0.61", "2.0.0"}, "web", ""},
		{"unknown version", session, []string{session}, []string{"web"}, []string{"unknown"}, "web", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			recorder := tracetest.NewSpanRecorder()
			provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
			defer provider.Shutdown(t.Context())
			ctx, span := provider.Tracer("test").Start(t.Context(), "request")
			headers := http.Header{
				"X-Telemetry-Session": tc.binding,
				"X-Client-Platform":   tc.platform,
				"X-Client-Version":    tc.version,
			}
			bound := Bind(ctx, headers, tc.actual)
			if _, ok := From(bound); ok {
				t.Fatal("client identity alone must not create a flow")
			}
			platform, version := ClientClaims(bound)
			if platform != tc.wantPlatform || version != tc.wantVersion {
				t.Fatal("context did not retain the bounded client identity")
			}
			span.End()
			got := map[string]string{}
			for _, attr := range recorder.Ended()[0].Attributes() {
				got[string(attr.Key)] = attr.Value.AsString()
			}
			if got["client.platform"] != tc.wantPlatform || got["app.client.version"] != tc.wantVersion {
				t.Fatal("unexpected bounded client identity")
			}
			for key := range got {
				if key != "client.platform" && key != "app.client.version" {
					t.Fatal("unexpected request claim attribute")
				}
			}
		})
	}
}
