//go:build tracing_runtime

package kickvoiceparticipantpostgres

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"regexp"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"go.opentelemetry.io/otel"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	worker "voice-platform/backend/internal/media/dispatch_voice_sfu_revocation"
	remove "voice-platform/backend/internal/media/remove_livekit_participant"
)

type dispatchInput struct {
	Schema string
	Retry  bool
}

func dispatchInNewProcess(t *testing.T, ctx context.Context, schema string, retry bool) workerGraphWant {
	t.Helper()
	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	input, _ := json.Marshal(dispatchInput{schema, retry})
	cmd := exec.CommandContext(ctx, executable, "-test.run=^TestWorkerProcessRestart$", "-test.timeout=15s")
	cmd.Env = append(os.Environ(), "TRACE_QA_DISPATCH_CHILD=1")
	cmd.Stdin = bytes.NewReader(input)
	out, err := cmd.Output()
	if err != nil {
		t.Fatal("isolated child dispatch failed", err)
	}
	ids := regexp.MustCompile("(?m)^attempt ([a-f0-9]{32}) ([a-f0-9]{16})").FindAllSubmatch(out, -1)
	if len(ids) != 1 {
		t.Fatal("expected one worker span from child process")
	}
	return workerGraphWant{Trace: string(ids[0][1]), Span: string(ids[0][2]), Name: workerAttemptName}
}

// The parent sends only the disposable schema and fault mode, never the cause.
func dispatchChild(t *testing.T) {
	var in dispatchInput
	if json.NewDecoder(os.Stdin).Decode(&in) != nil || !regexp.MustCompile("^voice_it_[a-f0-9]{32}$").MatchString(in.Schema) {
		t.Fatal("invalid isolated schema")
	}
	cfg, err := pgxpool.ParseConfig(os.Getenv("VOICE_PLATFORM_TEST_DATABASE_URL"))
	if err != nil || !net.ParseIP(cfg.ConnConfig.Host).IsLoopback() {
		t.Fatal("loopback database required")
	}
	for _, fallback := range cfg.ConnConfig.Fallbacks {
		if !net.ParseIP(fallback.Host).IsLoopback() {
			t.Fatal("nonlocal fallback")
		}
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = in.Schema
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal("isolated database unavailable")
	}
	defer pool.Close()
	endpoint := privateRuntimeURL(t, "TRACE_QA_SFU_URL")
	if in.Retry {
		outage := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(503) }))
		defer outage.Close()
		endpoint = outage.URL
	}
	client, err := remove.New(remove.Config{URL: endpoint, APIKey: "synthetic-qa", APISecret: "synthetic-qa-only-secret-1234567890"})
	if err != nil {
		t.Fatal(err)
	}
	recorder := tracetest.NewSpanRecorder()
	provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder), runtimeExporter(t))
	otel.SetTracerProvider(provider)
	defer provider.Shutdown(ctx)
	store := worker.NewRepository(worker.NewPoolDatabase(pool))
	result, err := worker.New(store, client).Dispatch(ctx, 1)
	if in.Retry {
		if err != worker.ErrPending || result.Pending != 1 {
			t.Fatal("expected retry")
		}
	} else if err != nil || result.Confirmed != 1 {
		t.Fatal("expected confirmation")
	}
	spans := recorder.Ended()
	if len(spans) != 1 || spans[0].Name() != workerAttemptName {
		t.Fatal("expected exactly one attempt")
	}
	sc := spans[0].SpanContext()
	fmt.Println("attempt", sc.TraceID(), sc.SpanID())
}
