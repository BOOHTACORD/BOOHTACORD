//go:build tracing_runtime

package relaysender

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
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

func TestRuntimeNotificationWorkerMobileRelayToTempo(t *testing.T) {
	fixture.TraceRuntime(t)
	ctx := t.Context()
	pool := fixture.New(t)
	scope := fixture.Scope(t, pool)
	fixture.Enable(t, pool, fixture.Recipient, prefs.ModeMentions)
	relayPool, sender, handler := pairedWorkerSender(t, pool, scope)
	var sends, polls atomic.Int32
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/notifications" {
			sends.Add(1)
			var started bool
			if err := pool.QueryRow(r.Context(), `SELECT attempt_started_at IS NOT NULL FROM notification_deliveries`).Scan(&started); err != nil || !started {
				t.Error("mobile relay called before durable attempt marker", err)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, r)
			if response.Code != http.StatusAccepted {
				t.Error("owned relay did not accept the request", response.Code)
				w.WriteHeader(500)
				return
			}
			// Simulate a lost response after the real relay committed the job.
			connection, _, err := w.(http.Hijacker).Hijack()
			if err != nil {
				t.Error("fixture failed to close relay response", err)
				return
			}
			connection.Close()
			return
		}
		if r.URL.Path == "/v1/receipts" {
			polls.Add(1)
		}
		handler.ServeHTTP(w, r)
	}))
	defer server.Close()
	local, err := url.Parse(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	// Redirect only the fixture's test client to its own TLS listener. The
	// production sender still creates and signs the original request body/path.
	sender.client = doFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "relay.example.invalid" || r.Header.Get("Cookie") != "" {
			t.Error("untrusted relay destination or ambient credentials")
			return nil, ErrConfiguration
		}
		request := r.Clone(r.Context())
		request.URL.Scheme, request.URL.Host, request.Host = local.Scheme, local.Host, local.Host
		return server.Client().Do(request)
	})
	if err := control.New(pool).Configure(ctx, true); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE notification_runtime_policy SET grace_seconds=0`); err != nil {
		t.Fatal(err)
	}
	telemetry := observe.NewRuntime()
	w := worker.Start(ctx, worker.Config{Telemetry: telemetry, Planner: plan.New(pool), Dispatch: delivery.New(pool), Scope: scope, Box: fixture.Box(t), Transports: map[string]delivery.Transport{"mobile_relay": sender}})
	defer func() {
		stop, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := w.Stop(stop); err != nil {
			t.Error(err)
		}
	}()
	fixture.AddDirect(t, pool, nil)
	fixture.WaitDelivery(t, pool, "accepted_by_relay", "none", 1)
	if err := w.Stop(ctx); err != nil {
		t.Fatal(err)
	}
	assertRelayExposition(t, pool, relayPool, telemetry)
	var jobs int
	if err := relayPool.QueryRow(ctx, `SELECT count(*) FROM relay_jobs WHERE kind='notification'`).Scan(&jobs); err != nil || jobs != 1 || sends.Load() != 1 || polls.Load() != 1 {
		t.Fatal("relay receipt recovery did not retain one job and one attempt", err)
	}
}
