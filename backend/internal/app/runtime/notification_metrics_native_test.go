//go:build tracing_runtime

package app

import (
	"strconv"
	"strings"
	"testing"
	"time"
)

func assertNativeNotificationSnapshot(t *testing.T, body string) {
	t.Helper()
	if strings.Contains(body, "private-fixture-string") {
		t.Fatal("unbounded native label escaped")
	}
	for _, line := range []string{
		`boohtacord_notification_observer_up 1`,
		`boohtacord_notification_oldest_due_seconds 0`,
		`boohtacord_notification_sending_enabled 0`,
		`boohtacord_notification_queue{stage="intent"} 0`,
		`boohtacord_notification_queue{stage="delivery"} 0`,
		`boohtacord_notification_queue{stage="inflight"} 0`,
		`boohtacord_notification_active_subscriptions{transport="web_push"} 0`,
		`boohtacord_notification_active_subscriptions{transport="mobile_relay"} 0`,
		`boohtacord_notification_results_total{reason="other",stage="retry",transport="web_push"} 4`,
		`boohtacord_notification_worker_health{worker="plan"} 1`,
		`boohtacord_notification_worker_health{worker="send"} 1`,
	} {
		if !strings.Contains(body, line+"\n") {
			t.Fatal("native source mismatch", line)
		}
		t.Log("QA_NATIVE_METRIC", line)
	}
	for _, worker := range []string{"plan", "send"} {
		prefix := `boohtacord_notification_worker_tick_timestamp_seconds{worker="` + worker + `"} `
		_, value, found := strings.Cut(body, prefix)
		value, _, _ = strings.Cut(value, "\n")
		timestamp, err := strconv.ParseFloat(value, 64)
		if !found || err != nil || timestamp < float64(time.Now().Add(-5*time.Second).Unix()) || timestamp > float64(time.Now().Unix()) {
			t.Fatal("native worker timestamp missing or stale", worker)
		}
		t.Log("QA_NATIVE_METRIC", prefix+value)
	}
}
