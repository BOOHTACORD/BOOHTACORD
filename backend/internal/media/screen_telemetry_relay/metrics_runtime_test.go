//go:build tracing_runtime

package screentelemetryrelay

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetrichttp"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/resource"
	"voice-platform/backend/internal/media/publish_screen_descriptor"
)

func privateMetricsEndpoint(t *testing.T, name string) string {
	t.Helper()
	value := os.Getenv(name)
	parsed, err := url.Parse(value)
	if err != nil || parsed.Scheme != "http" || parsed.User != nil {
		t.Fatal("isolated HTTP QA endpoint required")
	}
	ip := net.ParseIP(parsed.Hostname())
	if parsed.Hostname() != "localhost" && (ip == nil || !ip.IsLoopback()) {
		t.Fatal("only loopback QA endpoints are permitted")
	}
	return strings.TrimRight(value, "/")
}

func TestRuntimeScreenRelayMetricsReachPrometheus(t *testing.T) {
	collector := privateMetricsEndpoint(t, "TRACE_QA_COLLECTOR_URL")
	prometheus := privateMetricsEndpoint(t, "TRACE_QA_PROMETHEUS_URL")
	ctx := context.Background()
	exporter, err := otlpmetrichttp.New(ctx, otlpmetrichttp.WithEndpointURL(collector+"/v1/metrics"))
	if err != nil {
		t.Fatal(err)
	}
	var id [12]byte
	if _, err = rand.Read(id[:]); err != nil {
		t.Fatal(err)
	}
	instance := "issue835-qa-" + hex.EncodeToString(id[:])
	res, err := resource.New(ctx, resource.WithAttributes(attribute.String("service.name", "boohtacord-api"), attribute.String("service.instance.id", instance)))
	if err != nil {
		t.Fatal(err)
	}
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithResource(res), sdkmetric.WithReader(sdkmetric.NewPeriodicReader(exporter)))
	previous := otel.GetMeterProvider()
	otel.SetMeterProvider(provider)
	defer func() { otel.SetMeterProvider(previous); _ = provider.Shutdown(ctx) }()
	publication := publish_screen_descriptor.Publication{TrackSID: "TR_private", Scope: publish_screen_descriptor.Scope{
		AccountID: ownerAccountID, RoomID: "voice:" + channelID, MediaSessionID: "session-a", PublicationGeneration: 4,
	}}
	service, err := New(Dependencies{Authority: authorityStub{}, Publications: publicationStub{publication: publication},
		Watchers: watcherStoreStub{}, Audience: &audienceStub{}, Sequences: sequenceStub{}, Publisher: &eventPublisherStub{}})
	if err != nil {
		t.Fatal(err)
	}
	if err := service.Publish(ctx, Principal{AccountID: ownerAccountID}, ownerLeaseID, validEnvelope()); err != nil {
		t.Fatal(err)
	}
	if err := provider.ForceFlush(ctx); err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	checks := []struct{ metric, labelSelector string }{
		{"boohtacord_screen_telemetry_relay_operations_total", ""},
		{"boohtacord_screen_telemetry_relay_duration_seconds_count", ""},
		{"boohtacord_screen_telemetry_relay_duration_seconds_bucket", `,le="5.0"`},
	}
	verifyStored := func(expected string) {
		for _, check := range checks {
			query := check.metric + `{service_instance_id="` + instance + `",outcome="no_viewers"` + check.labelSelector + `}`
			endpoint := prometheus + "/api/v1/query?" + url.Values{"query": {query}}.Encode()
			deadline := time.Now().Add(45 * time.Second)
			found := false
			for time.Now().Before(deadline) {
				response, err := client.Get(endpoint)
				if err == nil {
					body, _ := io.ReadAll(io.LimitReader(response.Body, 1<<20))
					response.Body.Close()
					var payload struct {
						Status string `json:"status"`
						Data   struct {
							Result []struct {
								Value [2]json.RawMessage `json:"value"`
							} `json:"result"`
						} `json:"data"`
					}
					if response.StatusCode == http.StatusOK && json.Unmarshal(body, &payload) == nil && payload.Status == "success" && len(payload.Data.Result) > 0 {
						var value string
						if json.Unmarshal(payload.Data.Result[0].Value[1], &value) == nil && value == expected {
							found = true
							break
						}
					}
				}
				time.Sleep(time.Second)
			}
			if !found {
				t.Fatalf("synthetic relay metric %s never reached value %s in isolated Prometheus", check.metric, expected)
			}
		}
	}
	verifyStored("1")
	// A second operation makes the counter increase between Prometheus scrapes;
	// rate([5m]) and the dashboard's positive-observation guard only see that increment.
	if err := service.Publish(ctx, Principal{AccountID: ownerAccountID}, ownerLeaseID, validEnvelope()); err != nil {
		t.Fatal(err)
	}
	if err := provider.ForceFlush(ctx); err != nil {
		t.Fatal(err)
	}
	verifyStored("2")
	t.Log("synthetic relay counter and histogram reached isolated Prometheus and accumulated across two operations")
}
