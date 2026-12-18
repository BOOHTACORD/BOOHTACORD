//go:build tracing_runtime

package relaysender

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	activate "voice-platform/backend/internal/notifications/activate_device"
	observe "voice-platform/backend/internal/notifications/observe_delivery"
	reader "voice-platform/backend/internal/notifications/read_delivery_context"
	device "voice-platform/backend/internal/notifications/register_device"
	store "voice-platform/backend/internal/notifications/register_device/postgres"
	fixture "voice-platform/backend/internal/notifications/test_scenario"
	accept "voice-platform/backend/internal/pushrelay/accept_notification"
	api "voice-platform/backend/internal/pushrelay/http_api"
	observequeue "voice-platform/backend/internal/pushrelay/observe_queue"
	pair "voice-platform/backend/internal/pushrelay/pair_installation"
	relayfixture "voice-platform/backend/internal/pushrelay/test_scenario"
)

func pairedWorkerSender(t *testing.T, pool *pgxpool.Pool, scope reader.Scope) (*pgxpool.Pool, Sender, http.Handler) {
	t.Helper()
	ctx := t.Context()
	now := time.Now().UTC().Truncate(time.Microsecond)
	installPublic, installKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	relayPublic, relayKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	installationKey := base64.RawURLEncoding.EncodeToString(installPublic)
	registrar := device.New(store.New(pool), fixture.Box(t), nil, device.Config{Enabled: true, Origin: scope.Origin, InstallationID: scope.InstallationID, Namespace: scope.Namespace, MobileReady: true})
	enrollment, err := registrar.Register(ctx, device.Input{AccountID: fixture.Recipient, SessionDigest: [32]byte{2}, InstanceID: uuid.NewString(), Transport: "mobile_relay", Namespace: scope.Namespace, Permission: "granted", ConsentVersion: 1})
	if err != nil {
		t.Fatal(err)
	}
	relayPool := relayfixture.New(t)
	id, key := relayfixture.Enroll(t, relayPool, now)
	in := pair.Input{Origin: scope.Origin, InstallationID: scope.InstallationID, InstallationPublicKey: installationKey, BindingID: enrollment.Device.ID, Generation: 1, Namespace: scope.Namespace, Nonce: enrollment.Nonce}
	paired := pair.Service{Database: relayPool, SigningKey: relayKey, Namespace: scope.Namespace}
	signed, err := paired.Pair(ctx, relayfixture.Signed(t, key, "device", id, "POST", "/v1/grants", in, now), in, now)
	if err != nil {
		t.Fatal(err)
	}
	activation := activate.Service{Database: pool, Box: fixture.Box(t), Scope: scope, RelayPublicKey: relayPublic, InstallationPublicKey: installationKey}
	active, err := activation.Activate(ctx, fixture.Recipient, [32]byte{2}, enrollment.Device.ID, activate.Input{ExpectedGeneration: 1, Receipt: signed}, now)
	if err != nil || active.State != "active" {
		t.Fatal("owned mobile device activation failed", err)
	}
	sender, err := New(Config{Origin: "https://relay.example.invalid", Namespace: scope.Namespace, InstallationID: scope.InstallationID, ServerOrigin: scope.Origin, InstallationPrivateKey: installKey, RelayPublicKey: relayPublic})
	if err != nil {
		t.Fatal(err)
	}
	handler := api.Handler{Ready: true, Accept: accept.Service{Database: relayPool, Box: relayfixture.Box(t), Namespace: scope.Namespace}}
	return relayPool, sender, handler.Routes()
}

func assertRelayExposition(t *testing.T, pool, relayPool *pgxpool.Pool, telemetry *observe.Runtime) {
	t.Helper()
	local := fixture.Metrics(t, observe.NewCollector(pool), telemetry)
	remote := fixture.Metrics(t, observequeue.New(relayPool, "staging"))
	for _, line := range []string{
		`boohtacord_notification_results_total{reason="none",stage="attempt",transport="mobile_relay"} 1`,
		`boohtacord_notification_results_total{reason="none",stage="relay_accepted",transport="mobile_relay"} 1`,
		`boohtacord_notification_processing_seconds_count{stage="eligible"} 1`,
		`boohtacord_push_relay_observer_up{namespace="staging"} 1`,
		`boohtacord_push_relay_queue_pending{namespace="staging"} 1`,
		`boohtacord_push_relay_sending_enabled{namespace="staging"} 1`,
		`boohtacord_push_relay_results_total{namespace="staging",outcome="accepted_by_relay"} 1`,
		`boohtacord_push_relay_results_total{namespace="staging",outcome="accepted_by_provider"} 0`,
	} {
		if !strings.Contains(local+remote, line+"\n") {
			t.Fatal("expected actual notification metric absent", line)
		}
		t.Log("QA_NATIVE_METRIC", line)
	}
	age := regexp.MustCompile(`(?m)^boohtacord_push_relay_queue_oldest_seconds\{namespace="staging"\} [0-9.]+(?:e[+-]?[0-9]+)?$`).FindString(remote)
	if age == "" {
		t.Fatal("finite relay age observation absent")
	}
	t.Log("QA_NATIVE_METRIC", age)
}
