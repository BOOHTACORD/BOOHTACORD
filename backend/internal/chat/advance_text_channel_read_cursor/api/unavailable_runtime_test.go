//go:build tracing_runtime

package advancetextchannelreadcursorapi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetrichttp"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/resource"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	readcursor "voice-platform/backend/internal/chat/advance_text_channel_read_cursor"
)

func TestRuntimeUnavailableCursorReachesPrometheusAndTempo(t *testing.T) {
	collector := privateQAEndpoint(t, "TRACE_QA_COLLECTOR_URL")
	prometheus := privateQAEndpoint(t, "TRACE_QA_PROMETHEUS_URL")
	tempo := privateQAEndpoint(t, "TRACE_QA_TEMPO_URL")
	ctx := context.Background()
	var id [12]byte
	if _, err := rand.Read(id[:]); err != nil {
		t.Fatal(err)
	}
	instance := "issue835-cursor-" + hex.EncodeToString(id[:])
	res, err := resource.New(ctx, resource.WithAttributes(attribute.String("service.name", "boohtacord-api"), attribute.String("service.instance.id", instance)))
	if err != nil {
		t.Fatal(err)
	}
	metricExporter, err := otlpmetrichttp.New(ctx, otlpmetrichttp.WithEndpointURL(collector+"/v1/metrics"))
	if err != nil {
		t.Fatal(err)
	}
	meters := sdkmetric.NewMeterProvider(sdkmetric.WithResource(res), sdkmetric.WithReader(sdkmetric.NewPeriodicReader(metricExporter)))
	previous := otel.GetMeterProvider()
	otel.SetMeterProvider(meters)
	defer func() { otel.SetMeterProvider(previous); _ = meters.Shutdown(ctx) }()
	traceExporter, err := otlptracehttp.New(ctx, otlptracehttp.WithEndpointURL(collector+"/v1/traces"))
	if err != nil {
		t.Fatal(err)
	}
	traces := sdktrace.NewTracerProvider(sdktrace.WithResource(res), sdktrace.WithSyncer(traceExporter))
	defer traces.Shutdown(ctx)
	handler := NewHandler(advancerFunc(func(context.Context, readcursor.Input) (readcursor.Result, error) {
		return readcursor.Result{}, readcursor.ErrChannelUnavailable
	}))
	request := newRequest(`{"message_id":"33333333-3333-4333-8333-333333333333"}`)
	requestCtx, span := traces.Tracer("qa").Start(request.Context(), "cursor.request")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request.WithContext(requestCtx))
	span.End()
	if response.Code != http.StatusNotFound {
		t.Fatalf("status=%d", response.Code)
	}
	if err := meters.ForceFlush(ctx); err != nil {
		t.Fatal(err)
	}
	if err := traces.ForceFlush(ctx); err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	metricQuery := `boohtacord_read_cursor_unavailable_total{service_instance_id="` + instance + `"}`
	traceQuery := `{ resource.service.instance.id = "` + instance + `" && event:name = "app.channel.read_cursor.unavailable" }`
	waitForStored(t, client, prometheus+"/api/v1/query?"+url.Values{"query": {metricQuery}}.Encode(), false)
	waitForStored(t, client, tempo+"/api/search?"+url.Values{"q": {traceQuery}}.Encode(), true)
}

func waitForStored(t *testing.T, client *http.Client, endpoint string, isTrace bool) {
	t.Helper()
	deadline := time.Now().Add(45 * time.Second)
	for time.Now().Before(deadline) {
		response, err := client.Get(endpoint)
		if err == nil {
			body, _ := io.ReadAll(io.LimitReader(response.Body, 1<<20))
			response.Body.Close()
			var result struct {
				Status string            `json:"status"`
				Traces []json.RawMessage `json:"traces"`
				Data   struct {
					Result []struct {
						Value [2]json.RawMessage `json:"value"`
					} `json:"result"`
				} `json:"data"`
			}
			if response.StatusCode == http.StatusOK && json.Unmarshal(body, &result) == nil {
				if isTrace && len(result.Traces) > 0 {
					return
				}
				if !isTrace && result.Status == "success" && len(result.Data.Result) == 1 {
					var value string
					if json.Unmarshal(result.Data.Result[0].Value[1], &value) == nil && value == "1" {
						return
					}
				}
			}
		}
		time.Sleep(time.Second)
	}
	t.Fatal("synthetic cursor signal was not stored in the isolated QA backend")
}
