package screentelemetryrelay

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"go.opentelemetry.io/otel"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
	"voice-platform/backend/internal/media/publish_screen_descriptor"
	presence "voice-platform/backend/internal/media/screen_viewer_presence"
)

func TestPublishExportsBoundedOutcomesWithoutClaimingViewerDelivery(t *testing.T) {
	previous := otel.GetMeterProvider()
	reader := sdkmetric.NewManualReader()
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	otel.SetMeterProvider(provider)
	defer func() { otel.SetMeterProvider(previous); _ = provider.Shutdown(t.Context()) }()
	publication := publish_screen_descriptor.Publication{TrackSID: "TR_private", Scope: publish_screen_descriptor.Scope{
		AccountID: ownerAccountID, RoomID: "voice:" + channelID, MediaSessionID: "session-a", PublicationGeneration: 4,
	}}
	watcher := presence.Watcher{LeaseID: viewerLeaseID, AccountID: viewerAccountID}
	newService := func(watchers []presence.Watcher, sequenceErr error) Service {
		service, err := New(Dependencies{Authority: authorityStub{}, Publications: publicationStub{publication: publication},
			Watchers: watcherStoreStub{watchers: watchers}, Audience: &audienceStub{watchers: watchers},
			Sequences: sequenceStub{err: sequenceErr}, Publisher: &eventPublisherStub{}})
		if err != nil {
			t.Fatal(err)
		}
		return service
	}
	principal := Principal{AccountID: ownerAccountID, SessionDigest: [32]byte{1}}
	if err := newService(nil, nil).Publish(context.Background(), principal, ownerLeaseID, validEnvelope()); err != nil {
		t.Fatal(err)
	}
	if err := newService([]presence.Watcher{watcher}, nil).Publish(context.Background(), principal, ownerLeaseID, validEnvelope()); err != nil {
		t.Fatal(err)
	}
	if err := newService(nil, ErrRateLimited).Publish(context.Background(), principal, ownerLeaseID, validEnvelope()); err != ErrRateLimited {
		t.Fatal(err)
	}
	if err := newService(nil, ErrStale).Publish(context.Background(), principal, ownerLeaseID, validEnvelope()); err != ErrStale {
		t.Fatal(err)
	}
	if err := newService(nil, ErrCapacity).Publish(context.Background(), principal, ownerLeaseID, validEnvelope()); err != ErrCapacity {
		t.Fatal(err)
	}
	if err := newService(nil, nil).Publish(nil, principal, ownerLeaseID, validEnvelope()); err != ErrInvalid {
		t.Fatal(err)
	}
	denied := newService(nil, nil)
	denied.dependencies.Authority = authorityStub{err: ErrDenied}
	if err := denied.Publish(context.Background(), principal, ownerLeaseID, validEnvelope()); err != ErrDenied {
		t.Fatal(err)
	}
	unauthorized := newService([]presence.Watcher{watcher}, nil)
	unauthorized.dependencies.Audience = &audienceStub{}
	if err := unauthorized.Publish(context.Background(), principal, ownerLeaseID, validEnvelope()); err != nil {
		t.Fatal(err)
	}
	unavailable := newService([]presence.Watcher{watcher}, nil)
	unavailable.dependencies.Audience = &audienceStub{err: errors.New("synthetic outage")}
	if err := unavailable.Publish(context.Background(), principal, ownerLeaseID, validEnvelope()); err != ErrUnavailable {
		t.Fatal(err)
	}
	var metrics metricdata.ResourceMetrics
	if err := reader.Collect(t.Context(), &metrics); err != nil {
		t.Fatal(err)
	}
	got := map[string]int64{}
	for _, scope := range metrics.ScopeMetrics {
		for _, m := range scope.Metrics {
			if m.Name != "boohtacord.screen.telemetry.relay.operations" {
				continue
			}
			values, ok := m.Data.(metricdata.Sum[int64])
			if !ok {
				t.Fatal("expected counter")
			}
			for _, point := range values.DataPoints {
				label, ok := point.Attributes.Value("outcome")
				if !ok {
					t.Fatal("missing outcome")
				}
				got[label.AsString()] += point.Value
			}
		}
	}
	for _, outcome := range []string{"no_viewers", "no_authorized_viewers", "enqueued", "rate_limited", "stale", "capacity", "invalid", "denied", "unavailable"} {
		if got[outcome] != 1 {
			t.Fatalf("outcome %s count=%d", outcome, got[outcome])
		}
	}
	if len(got) != 9 {
		t.Fatalf("unexpected outcome labels: %v", got)
	}
	encoded, err := json.Marshal(metrics)
	if err != nil {
		t.Fatal(err)
	}
	for _, secret := range []string{ownerAccountID, viewerAccountID, ownerLeaseID, viewerLeaseID, "session-a", "TR_private"} {
		if strings.Contains(string(encoded), secret) {
			t.Fatal("private identifier leaked into relay metrics")
		}
	}
}
