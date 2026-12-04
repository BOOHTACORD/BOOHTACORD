//go:build tracing_runtime

package tracehttp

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

	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	"go.opentelemetry.io/otel/sdk/resource"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
)

func TestRuntimeDeafenAcceptanceEventReachesTempo(t *testing.T) {
	collector := issue835PrivateURL(t, "TRACE_QA_COLLECTOR_URL")
	tempo := issue835PrivateURL(t, "TRACE_QA_TEMPO_URL")
	ctx := context.Background()
	exporter, err := otlptracehttp.New(ctx, otlptracehttp.WithEndpointURL(collector+"/v1/traces"))
	if err != nil {
		t.Fatal(err)
	}
	var id [20]byte
	if _, err = rand.Read(id[:]); err != nil {
		t.Fatal(err)
	}
	version := hex.EncodeToString(id[:])
	res, err := resource.New(ctx, resource.WithAttributes(attribute.String("service.name", "boohtacord-api"), attribute.String("service.version", version)))
	if err != nil {
		t.Fatal(err)
	}
	provider := sdktrace.NewTracerProvider(sdktrace.WithResource(res), sdktrace.WithSyncer(exporter))
	defer provider.Shutdown(ctx)
	mux := http.NewServeMux()
	mux.HandleFunc("PUT /api/v1/voice/leases/{leaseID}/deafen/v1", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	request := httptest.NewRequest(http.MethodPut, "/api/v1/voice/leases/synthetic/deafen/v1", nil)
	Middleware(provider.Tracer("qa"), mux, mux).ServeHTTP(httptest.NewRecorder(), request)
	if err := provider.ForceFlush(ctx); err != nil {
		t.Fatal(err)
	}
	query := `{ resource.service.version = "` + version + `" && event:name = "app.voice.deafen.updated" }`
	endpoint := tempo + "/api/search?" + url.Values{"q": {query}}.Encode()
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	deadline := time.Now().Add(25 * time.Second)
	for time.Now().Before(deadline) {
		response, err := client.Get(endpoint)
		if err == nil {
			body, _ := io.ReadAll(io.LimitReader(response.Body, 1<<20))
			response.Body.Close()
			var data struct {
				Traces []json.RawMessage `json:"traces"`
			}
			if response.StatusCode == http.StatusOK && json.Unmarshal(body, &data) == nil && len(data.Traces) > 0 {
				t.Log("synthetic deafen HTTP acceptance event reached isolated Tempo")
				return
			}
		}
		time.Sleep(500 * time.Millisecond)
	}
	t.Fatal("synthetic deafen event was not searchable in isolated Tempo")
}
