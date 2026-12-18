//go:build tracing_runtime

package app

import (
	"context"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"voice-platform/backend/internal/app/lifecycle"
	runtimeconfig "voice-platform/backend/internal/config/runtime"
	fixture "voice-platform/backend/internal/notifications/test_scenario"
	httpmetrics "voice-platform/backend/internal/observability/http_metrics"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
)

func TestNotificationMetricDeliveryThroughRemoteCollector(t *testing.T) {
	if os.Getenv("TRACE_QA_NOTIFICATION_RUNTIME") != "1" {
		t.Skip("explicit isolated notification runtime required")
	}
	pool := fixture.New(t)
	ctx := t.Context()
	if _, err := pool.Exec(ctx, "INSERT INTO notification_counters(metric,reason,transport,value) VALUES ('retry','private-fixture-string','web_push',4)"); err != nil {
		t.Fatal(err)
	}
	flush := fixture.MetricRuntime(t)
	recorder := httpmetrics.New()
	var stack lifecycle.Stack
	defer func() {
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := stack.Close(shutdown); err != nil {
			t.Error(err)
		}
	}()
	if err := startNotifications(ctx, pool, runtimeconfig.Config{}, eventhub.New(16), recorder, &stack); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(5 * time.Second)
	for {
		response := httptest.NewRecorder()
		recorder.Handler().ServeHTTP(response, httptest.NewRequest("GET", "/metrics", nil))
		body := response.Body.String()
		if response.Code == 200 && strings.Contains(body, "boohtacord_notification_worker_health{worker=\"plan\"} 1") && strings.Contains(body, "boohtacord_notification_worker_health{worker=\"send\"} 1") {
			assertNativeNotificationSnapshot(t, body)
			t.Log("QA_NATIVE_NOTIFICATION_UP=1 RETRY_OTHER=4 WORKERS=2")
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("actual native notification workers were not observed")
		}
		time.Sleep(100 * time.Millisecond)
	}
	flush()
	source := `service_name="boohtacord-api",service_version="` + os.Getenv("APP_VERSION") + `"`
	fixture.WaitNotificationMetric(t, `boohtacord_notification_observer_up{`+source+`}`, 1)
	fixture.WaitNotificationMetric(t, `boohtacord_notification_results_total{`+source+`,stage="retry",reason="other",transport="web_push"}`, 4)
	fixture.WaitNotificationMetric(t, `boohtacord_notification_sending_enabled{`+source+`}`, 0)
	fixture.WaitNotificationMetric(t, `boohtacord_notification_oldest_due_seconds{`+source+`}`, 0)
	for _, stage := range []string{"intent", "delivery", "inflight"} {
		fixture.WaitNotificationMetric(t, `boohtacord_notification_queue{`+source+`,stage="`+stage+`"}`, 0)
	}
	for _, transport := range []string{"web_push", "mobile_relay"} {
		fixture.WaitNotificationMetric(t, `boohtacord_notification_active_subscriptions{`+source+`,transport="`+transport+`"}`, 0)
	}
	for _, worker := range []string{"plan", "send"} {
		selector := source + `,worker="` + worker + `"`
		fixture.WaitNotificationMetric(t, `boohtacord_notification_worker_health{`+selector+`}`, 1)
		fixture.WaitNotificationMetric(t, `(time()-boohtacord_notification_worker_tick_timestamp_seconds{`+selector+`}) < bool 60`, 1)
	}
	verifySnapshotOutage(t, pool, recorder, flush, source)
}

func verifySnapshotOutage(t *testing.T, pool *pgxpool.Pool, recorder *httpmetrics.Recorder, flush func(), source string) {
	t.Helper()
	if _, err := pool.Exec(t.Context(), `ALTER TABLE notification_runtime_policy RENAME TO notification_runtime_policy_qa_unavailable`); err != nil {
		t.Fatal(err)
	}
	restore := func() error {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, err := pool.Exec(ctx, `ALTER TABLE notification_runtime_policy_qa_unavailable RENAME TO notification_runtime_policy`)
		return err
	}
	restored := false
	defer func() {
		if !restored {
			if err := restore(); err != nil {
				t.Error(err)
			}
		}
	}()
	response := httptest.NewRecorder()
	recorder.Handler().ServeHTTP(response, httptest.NewRequest("GET", "/metrics", nil))
	if body := response.Body.String(); response.Code != 200 || !strings.Contains(body, "boohtacord_notification_observer_up 0") || strings.Contains(body, "boohtacord_notification_results_total{") {
		t.Fatal("unavailable native snapshot emitted trustworthy-looking results")
	}
	flush()
	fixture.WaitNotificationMetric(t, `boohtacord_notification_observer_up{`+source+`}`, 0)
	if err := restore(); err != nil {
		t.Fatal(err)
	}
	restored = true
	flush()
	fixture.WaitNotificationMetric(t, `boohtacord_notification_observer_up{`+source+`}`, 1)
	fixture.WaitNotificationMetric(t, `boohtacord_notification_results_total{`+source+`,stage="retry",reason="other",transport="web_push"}`, 4)
}
