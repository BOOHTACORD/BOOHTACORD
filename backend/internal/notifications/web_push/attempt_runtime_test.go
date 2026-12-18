//go:build tracing_runtime

package webpush

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	control "voice-platform/backend/internal/notifications/control_delivery"
	delivery "voice-platform/backend/internal/notifications/dispatch_delivery"
	worker "voice-platform/backend/internal/notifications/dispatch_delivery/worker"
	observe "voice-platform/backend/internal/notifications/observe_delivery"
	plan "voice-platform/backend/internal/notifications/plan_delivery"
	prefs "voice-platform/backend/internal/notifications/preferences"
	fixture "voice-platform/backend/internal/notifications/test_scenario"
)

func TestRuntimeNotificationWorkerWebPushToTempo(t *testing.T) {
	fixture.TraceRuntime(t)
	for _, test := range []struct {
		name          string
		responses     []int
		state, reason string
		attempts      int
	}{
		{"retry_then_accept", []int{503, 201}, "accepted_by_provider", "none", 2},
		{"invalid_binding", []int{410}, "permanent_failure", "invalid_binding", 1},
		{"configuration_retry", []int{401}, "retry", "configuration_error", 1},
		{"provider_rejection", []int{400}, "permanent_failure", "provider_error", 1},
		{"ambiguous_written", []int{0}, "delivery_unknown", "transport_unknown", 1},
		{"transport_unavailable", nil, "retry", "configuration_error", 1},
	} {
		t.Run(test.name, func(t *testing.T) {
			ctx := t.Context()
			pool := fixture.New(t)
			scope := fixture.Scope(t, pool)
			fixture.Enable(t, pool, fixture.Recipient, prefs.ModeMentions)
			var calls atomic.Int32
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				call := int(calls.Add(1)) - 1
				body, err := io.ReadAll(io.LimitReader(r.Body, 65536))
				if err != nil || len(body) == 0 || strings.Contains(string(body), "direct_message") || r.Header.Get("TTL") == "" || r.Header.Get("Topic") == "" {
					t.Error("notification request was not a bounded encrypted push")
				}
				var started bool
				if err = pool.QueryRow(r.Context(), `SELECT attempt_started_at IS NOT NULL FROM notification_deliveries`).Scan(&started); err != nil || !started {
					t.Error("transport called before durable attempt marker", err)
				}
				if call >= len(test.responses) {
					t.Error("unexpected additional provider call")
					w.WriteHeader(500)
					return
				}
				if test.responses[call] == 0 {
					connection, _, err := w.(http.Hijacker).Hijack()
					if err != nil {
						t.Error("fixture failed to close written request", err)
						return
					}
					connection.Close()
					return
				}
				w.WriteHeader(test.responses[call])
				_, _ = w.Write([]byte("synthetic-private-provider-body"))
			}))
			defer server.Close()
			host := server.Certificate().DNSNames[0]
			device := fixture.AddDeviceAt(t, pool, fixture.Recipient, "https://"+host+"/synthetic-private-endpoint")
			transports := map[string]delivery.Transport{}
			if len(test.responses) != 0 {
				transports["web_push"] = pinnedFixtureSender(t, server, host)
			}
			if err := control.New(pool).Configure(ctx, true); err != nil {
				t.Fatal(err)
			}
			if _, err := pool.Exec(ctx, `UPDATE notification_runtime_policy SET grace_seconds=0`); err != nil {
				t.Fatal(err)
			}
			telemetry := observe.NewRuntime()
			w := worker.Start(ctx, worker.Config{Telemetry: telemetry, Planner: plan.New(pool), Dispatch: delivery.New(pool), Scope: scope, Box: fixture.Box(t), Transports: transports})
			defer func() {
				stop, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				defer cancel()
				if err := w.Stop(stop); err != nil {
					t.Error(err)
				}
			}()
			fixture.AddDirect(t, pool, nil)
			fixture.WaitDelivery(t, pool, test.state, test.reason, test.attempts)
			if err := w.Stop(ctx); err != nil {
				t.Fatal(err)
			}
			assertWorkerExposition(t, fixture.Metrics(t, observe.NewCollector(pool), telemetry), test.name, test.attempts)
			if calls.Load() != int32(len(test.responses)) {
				t.Fatal("transport call cardinality differs from durable attempts")
			}
			if test.name == "invalid_binding" {
				var state string
				if err := pool.QueryRow(ctx, `SELECT state FROM notification_devices WHERE id=$1`, device.ID).Scan(&state); err != nil || state != "invalid" {
					t.Fatal("invalid binding was not durably revoked", err)
				}
			}
		})
	}
}
