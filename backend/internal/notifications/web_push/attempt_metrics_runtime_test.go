//go:build tracing_runtime

package webpush

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	control "voice-platform/backend/internal/notifications/control_delivery"
	delivery "voice-platform/backend/internal/notifications/dispatch_delivery"
	worker "voice-platform/backend/internal/notifications/dispatch_delivery/worker"
	observe "voice-platform/backend/internal/notifications/observe_delivery"
	plan "voice-platform/backend/internal/notifications/plan_delivery"
	prefs "voice-platform/backend/internal/notifications/preferences"
	fixture "voice-platform/backend/internal/notifications/test_scenario"
)

func TestRuntimeNotificationWorkerProcessingMetrics(t *testing.T) {
	if os.Getenv("TRACE_QA_NOTIFICATION_RUNTIME") != "1" {
		t.Skip("explicit isolated notification runtime required")
	}
	pool := fixture.New(t)
	flush := fixture.MetricRuntime(t)
	ctx := t.Context()
	var calls atomic.Int32
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.WriteHeader(http.StatusCreated)
	}))
	defer server.Close()
	host := server.Certificate().DNSNames[0]
	fixture.Enable(t, pool, fixture.Recipient, prefs.ModeMentions)
	fixture.AddDeviceAt(t, pool, fixture.Recipient, "https://"+host+"/synthetic-private-endpoint")
	if err := control.New(pool).Configure(ctx, true); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE notification_runtime_policy SET grace_seconds=0`); err != nil {
		t.Fatal(err)
	}
	collector := observe.NewCollector(pool)
	telemetry := observe.NewRuntime()
	meter := otel.Meter("boohtacord/notifications")
	registration, err := collector.RegisterExport(meter)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := registration.Unregister(); err != nil {
			t.Error(err)
		}
	}()
	if err := telemetry.RegisterExport(meter); err != nil {
		t.Fatal(err)
	}
	transports := map[string]delivery.Transport{"web_push": pinnedFixtureSender(t, server, host)}
	w := worker.Start(ctx, worker.Config{Telemetry: telemetry, Planner: plan.New(pool), Dispatch: delivery.New(pool), Scope: fixture.Scope(t, pool), Box: fixture.Box(t), Transports: transports})
	defer func() {
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := w.Stop(shutdown); err != nil {
			t.Error(err)
		}
	}()
	fixture.AddDirect(t, pool, nil)
	fixture.WaitDelivery(t, pool, "accepted_by_provider", "none", 1)
	if calls.Load() != 1 {
		t.Fatal("actual worker attempt did not finish exactly once")
	}
	native := fixture.Metrics(t, collector, telemetry)
	for _, line := range []string{
		`boohtacord_notification_processing_seconds_count{stage="eligible"} 1`,
		`boohtacord_notification_processing_seconds_count{stage="provider_accepted"} 1`,
		`boohtacord_notification_results_total{reason="none",stage="provider_accepted",transport="web_push"} 1`,
	} {
		if !strings.Contains(native, line+"\n") {
			t.Fatal("native worker result missing", line)
		}
		t.Log("QA_NATIVE_METRIC", line)
	}
	flush()
	source := `service_name="boohtacord-api",service_version="` + os.Getenv("APP_VERSION") + `"`
	fixture.WaitNotificationMetric(t, `boohtacord_notification_results_total{`+source+`,stage="provider_accepted",reason="none",transport="web_push"}`, 1)
	fixture.WaitNotificationMetric(t, `boohtacord_notification_results_total{`+source+`,stage="attempt",reason="none",transport="web_push"}`, 1)
	fixture.AddText(t, pool, []string{fixture.Recipient})
	fixture.WaitAcceptedCount(t, pool, 2)
	if err := w.Stop(ctx); err != nil || calls.Load() != 2 {
		t.Fatal("two independent worker attempts did not complete", err)
	}
	flush()
	fixture.WaitNotificationMetric(t, `boohtacord_notification_results_total{`+source+`,stage="provider_accepted",reason="none",transport="web_push"}`, 2)
	for _, stage := range []string{"eligible", "provider_accepted"} {
		selector := source + `,stage="` + stage + `"`
		fixture.WaitNotificationMetric(t, `boohtacord_notification_processing_seconds_count{`+selector+`}`, 2)
		fixture.WaitNotificationMetric(t, `boohtacord_notification_processing_seconds_bucket{`+selector+`,le="+Inf"}`, 2)
	}
}
