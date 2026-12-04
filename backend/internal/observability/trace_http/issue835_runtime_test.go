//go:build tracing_runtime

package tracehttp

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	"go.opentelemetry.io/otel/sdk/resource"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
)

func issue835PrivateURL(t *testing.T, name string) string {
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

func TestIssue835StoredHTTPOutcomes(t *testing.T) {
	collector := issue835PrivateURL(t, "TRACE_QA_COLLECTOR_URL")
	tempo := issue835PrivateURL(t, "TRACE_QA_TEMPO_URL")
	ctx := context.Background()
	exporter, err := otlptracehttp.New(ctx, otlptracehttp.WithEndpointURL(collector+"/v1/traces"))
	if err != nil {
		t.Fatal(err)
	}
	var revision [20]byte
	if _, err := rand.Read(revision[:]); err != nil {
		t.Fatal(err)
	}
	version := hex.EncodeToString(revision[:])
	res, err := resource.New(ctx, resource.WithAttributes(
		attribute.String("service.name", "boohtacord-api"),
		attribute.String("service.version", version),
	))
	if err != nil {
		t.Fatal(err)
	}
	provider := sdktrace.NewTracerProvider(sdktrace.WithResource(res), sdktrace.WithSyncer(exporter))
	defer provider.Shutdown(ctx)
	for _, status := range []int{404, 429, 503} {
		mux := http.NewServeMux()
		mux.HandleFunc("PUT /api/v1/channels/{channelID}/read-cursor", func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(status)
		})
		request := httptest.NewRequest(http.MethodPut, "/api/v1/channels/synthetic/read-cursor", nil)
		response := httptest.NewRecorder()
		Middleware(provider.Tracer("qa"), mux, mux).ServeHTTP(response, request)
		if response.Code != status {
			t.Fatalf("unexpected synthetic response: %d", response.Code)
		}
	}
	if err := provider.ForceFlush(ctx); err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	for _, status := range []string{"404", "429", "503"} {
		query := `{ resource.service.name = "boohtacord-api" && resource.service.version = "` + version + `" && .http.response.status_code = ` + status + ` }`
		endpoint := tempo + "/api/search?" + url.Values{"q": {query}}.Encode()
		deadline := time.Now().Add(20 * time.Second)
		found := false
		for time.Now().Before(deadline) {
			response, err := client.Get(endpoint)
			if err == nil {
				body, _ := io.ReadAll(io.LimitReader(response.Body, 1<<20))
				response.Body.Close()
				var data struct {
					Traces []json.RawMessage `json:"traces"`
				}
				if response.StatusCode == http.StatusOK && json.Unmarshal(body, &data) == nil && len(data.Traces) > 0 {
					found = true
					break
				}
			}
			time.Sleep(500 * time.Millisecond)
		}
		if !found {
			t.Fatalf("synthetic HTTP %s was not searchable in isolated Tempo", status)
		}
	}
	t.Log("synthetic 404, 429 and 503 server spans were stored and searchable in Tempo")
}
