//go:build tracing_runtime

package kickvoiceparticipantpostgres

import (
	"context"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"
)

func runtimeExporter(t *testing.T) sdktrace.TracerProviderOption {
	t.Helper()
	collector := privateRuntimeURL(t, "TRACE_QA_COLLECTOR_URL")
	exporter, err := otlptracehttp.New(context.Background(), otlptracehttp.WithEndpointURL(collector+"/v1/traces"), otlptracehttp.WithInsecure(), otlptracehttp.WithTimeout(3*time.Second))
	if err != nil {
		t.Fatal(err)
	}
	return sdktrace.WithSyncer(exporter)
}

func verifyWorkerStored(t *testing.T, spans []sdktrace.ReadOnlySpan) {
	t.Helper()
	if len(spans) != 3 || spans[2].Name() != "admin.revoke" {
		t.Fatal("missing original admin command")
	}
	record := func(span sdktrace.ReadOnlySpan) workerGraphWant {
		sc := span.SpanContext()
		return workerGraphWant{Trace: sc.TraceID().String(), Span: sc.SpanID().String(), Name: span.Name()}
	}
	verifyWorkerAttempts(t, record(spans[2]), record(spans[0]), record(spans[1]))
}

func verifyWorkerAttempts(t *testing.T, cause, first, second workerGraphWant) {
	t.Helper()
	if first.Trace == second.Trace || first.Trace == cause.Trace || second.Trace == cause.Trace {
		t.Fatal("attempts must start fresh traces")
	}
	verifyWorkerRecord(t, cause)
	for i, want := range []workerGraphWant{first, second} {
		if want.Name != workerAttemptName {
			t.Fatal("unexpected worker operation")
		}
		want.CauseTrace, want.CauseSpan = cause.Trace, cause.Span
		want.Attempt = []string{"1", "2"}[i]
		want.Result = []string{"retry", "participant_absent"}[i]
		want.Outcome = []string{"failed", "success"}[i]
		verifyWorkerRecord(t, want)
	}
}

func verifyWorkerRecord(t *testing.T, want workerGraphWant) {
	t.Helper()
	sources := []string{privateRuntimeURL(t, "TRACE_QA_TEMPO_URL")}
	if os.Getenv("TRACE_QA_GRAFANA_URL") != "" {
		base := privateRuntimeURL(t, "TRACE_QA_GRAFANA_URL")
		u, err := url.Parse(base)
		if err != nil || u.Hostname() != "127.0.0.1" || u.Port() == "" || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
			t.Fatal("Grafana QA requires an explicit loopback port")
		}
		sources = append(sources, base+"/api/datasources/proxy/uid/boohtacord_tempo")
	}
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	defer client.CloseIdleConnections()
	for index, base := range sources {
		deadline := time.Now().Add(15 * time.Second)
		for {
			response, err := client.Get(base + "/api/traces/" + want.Trace)
			if err == nil {
				body, readErr := io.ReadAll(io.LimitReader(response.Body, (1<<20)+1))
				response.Body.Close()
				if len(body) > 1<<20 {
					t.Fatal("worker trace exceeded QA limit")
				}
				for _, secret := range []string{"synthetic-qa-only-secret", "Bearer ", "Authorization"} {
					if strings.Contains(string(body), secret) {
						t.Fatal("secret exported")
					}
				}
				if response.StatusCode == 200 && readErr == nil && matchesWorkerGraph(body, want) {
					t.Logf("verified stored graph source=%d operation=%s attempt=%s", index, want.Name, want.Attempt)
					break
				}
			}
			if time.Now().After(deadline) {
				t.Fatalf("worker graph absent or mismatched at source %d for %s", index, want.Name)
			}
			time.Sleep(250 * time.Millisecond)
		}
	}
}

func privateRuntimeURL(t *testing.T, key string) string {
	t.Helper()
	raw := os.Getenv(key)
	if raw == "" {
		t.Skip("isolated runtime endpoint required: " + key)
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme != "http" || parsed.User != nil {
		t.Fatal("expected synthetic QA URL")
	}
	ip := net.ParseIP(parsed.Hostname())
	if ip == nil || (!ip.IsPrivate() && !ip.IsLoopback()) {
		t.Fatal("QA endpoint must be private")
	}
	return strings.TrimRight(raw, "/")
}
