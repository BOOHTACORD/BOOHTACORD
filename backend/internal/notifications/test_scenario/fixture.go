// Package testscenario owns synthetic notification fixtures, never runtime data.
package testscenario

import (
	"context"
	"encoding/hex"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"go.opentelemetry.io/otel"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"
	"voice-platform/backend/internal/database/migrate"
	tracing "voice-platform/backend/internal/observability/start_tracing"
	fixture "voice-platform/backend/internal/testsupport/postgres"
)

// TraceRuntime exports the actual worker's spans only to the explicitly owned
// loopback tracing fixture. The installed provider and production are excluded.
func TraceRuntime(t *testing.T) {
	t.Helper()
	if os.Getenv("TRACE_QA_NOTIFICATION_RUNTIME") != "1" {
		t.Skip("explicit isolated notification runtime required")
	}
	endpoint, err := url.Parse(os.Getenv("TRACE_QA_COLLECTOR_URL"))
	if err != nil || endpoint.Scheme != "http" || endpoint.Hostname() != "127.0.0.1" || endpoint.Port() == "" || endpoint.User != nil || endpoint.Path != "" || endpoint.RawQuery != "" || endpoint.Fragment != "" {
		t.Fatal("owned loopback Collector required")
	}
	if version, err := hex.DecodeString(os.Getenv("APP_VERSION")); err != nil || len(version) != 20 {
		t.Fatal("exact QA source version required")
	}
	t.Setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "")
	t.Setenv("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT", strings.TrimRight(endpoint.String(), "/")+"/v1/traces")
	t.Setenv("OTEL_EXPORTER_OTLP_PROTOCOL", "http/protobuf")
	t.Setenv("OTEL_INGEST_AUTH", "")
	t.Setenv("OTEL_TRACES_SAMPLER", "always_on")
	previous := otel.GetTracerProvider()
	stop, err := tracing.Start(t.Context())
	if err != nil {
		t.Fatal("start notification QA exporter", err)
	}
	t.Cleanup(func() {
		defer otel.SetTracerProvider(previous)
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := stop(ctx); err != nil {
			t.Error("flush notification QA exporter", err)
		}
	})
}

const Author = "11111111-1111-4111-8111-111111111111"
const Recipient = "22222222-2222-4222-8222-222222222222"
const Outsider = "33333333-3333-4333-8333-333333333333"
const Channel = "44444444-4444-4444-8444-444444444444"
const Direct = "55555555-5555-4555-8555-555555555555"
const Category = "66666666-6666-4666-8666-666666666666"

func New(t testing.TB) *pgxpool.Pool {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool := fixture.New(t, ctx, "VOICE_PLATFORM_TEST_DATABASE_URL", fixture.LoopbackIP)
	if err := migrate.Run(ctx, pool); err != nil {
		t.Fatal(err)
	}
	for i, id := range []string{Author, Recipient, Outsider} {
		role := "MEMBER"
		if id == Outsider {
			role = "ADMINISTRATOR"
		}
		if _, err := pool.Exec(ctx, `INSERT INTO users(id,login,display_name,password_hash,role) VALUES($1,$2,'Synthetic','test',$3)`, id, "notify"+string(rune('a'+i)), role); err != nil {
			t.Fatal(err)
		}
		digest := [32]byte{byte(i + 1)}
		if _, err := pool.Exec(ctx, `INSERT INTO sessions(token_digest,user_id)VALUES($1,$2)`, digest[:], id); err != nil {
			t.Fatal(err)
		}
	}
	for _, sql := range []string{
		`INSERT INTO categories(id,name,position)VALUES('` + Category + `','Synthetic',0)`,
		`INSERT INTO channels(id,category_id,name,kind,position)VALUES('` + Channel + `','` + Category + `','Synthetic','TEXT',0)`,
		`INSERT INTO direct_messages(id,participant_one_id,participant_two_id)VALUES('` + Direct + `','` + Author + `','` + Recipient + `')`,
	} {
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	return pool
}

// Metrics reads the actual private collector exposition for fixture data.
func Metrics(t testing.TB, collectors ...prometheus.Collector) string {
	t.Helper()
	registry := prometheus.NewRegistry()
	registry.MustRegister(collectors...)
	response := httptest.NewRecorder()
	promhttp.HandlerFor(registry, promhttp.HandlerOpts{}).ServeHTTP(response, httptest.NewRequest("GET", "/metrics", nil))
	if response.Code != 200 {
		t.Fatal("fixture metrics exposition unavailable")
	}
	return response.Body.String()
}
