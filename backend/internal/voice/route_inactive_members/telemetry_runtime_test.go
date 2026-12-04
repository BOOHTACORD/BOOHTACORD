//go:build tracing_runtime

package routeinactivemembers

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"testing"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetrichttp"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/resource"
)

func TestRuntimeAFKLeaseRevocationReachesPrometheus(t *testing.T) {
	collector := afkQAEndpoint(t, "TRACE_QA_COLLECTOR_URL")
	prometheus := afkQAEndpoint(t, "TRACE_QA_PROMETHEUS_URL")
	pool := newRouteFixture(t)
	ctx := context.Background()
	var id [12]byte
	if _, err := rand.Read(id[:]); err != nil {
		t.Fatal(err)
	}
	instance := "issue835-afk-" + hex.EncodeToString(id[:])
	res, err := resource.New(ctx, resource.WithAttributes(attribute.String("service.name", "boohtacord-api"), attribute.String("service.instance.id", instance)))
	if err != nil {
		t.Fatal(err)
	}
	exporter, err := otlpmetrichttp.New(ctx, otlpmetrichttp.WithEndpointURL(collector+"/v1/metrics"))
	if err != nil {
		t.Fatal(err)
	}
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithResource(res), sdkmetric.WithReader(sdkmetric.NewPeriodicReader(exporter)))
	previous := otel.GetMeterProvider()
	otel.SetMeterProvider(provider)
	defer func() { otel.SetMeterProvider(previous); _ = provider.Shutdown(ctx) }()
	hub, cleanup := afkRuntimeFixture(t, pool)
	defer cleanup()
	moved, err := New(pool, hub).RouteInactive(ctx)
	if err != nil || moved != 1 {
		t.Fatalf("isolated AFK move: moved=%d err=%v", moved, err)
	}
	if err := provider.ForceFlush(ctx); err != nil {
		t.Fatal(err)
	}
	query := `boohtacord_voice_afk_transitions_total{service_instance_id="` + instance + `",outcome="lease_revoked"}`
	waitForAFKMetric(t, prometheus, query)
}
