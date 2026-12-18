package centralprojection

import "testing"

func TestNotificationMetricMirrorRemainsPrivate(t *testing.T) {
	for _, suffix := range []string{
		"observer_up", "queue", "oldest_due_seconds", "sending_enabled", "active_subscriptions",
		"results_total", "worker_health", "worker_tick_timestamp_seconds", "processing_seconds",
	} {
		if MetricNames["boohtacord_notification_"+suffix] {
			t.Fatalf("private notification metric unexpectedly admitted to installation gateway: %s", suffix)
		}
	}
}
