package screentelemetryrelay

import (
	"context"
	"testing"

	"go.opentelemetry.io/otel"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
	"voice-platform/backend/internal/media/publish_screen_descriptor"
	presence "voice-platform/backend/internal/media/screen_viewer_presence"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
)

type panickingPublisher struct{}

func (panickingPublisher) PublishToAccountsTransientCoalesced([]string, eventhub.Event, string) {
	panic("synthetic publisher failure")
}

func TestPublisherPanicIsNotRecordedAsEnqueued(t *testing.T) {
	previous := otel.GetMeterProvider()
	reader := sdkmetric.NewManualReader()
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	otel.SetMeterProvider(provider)
	defer func() { otel.SetMeterProvider(previous); _ = provider.Shutdown(t.Context()) }()
	publication := publish_screen_descriptor.Publication{TrackSID: "TR_private", Scope: publish_screen_descriptor.Scope{
		AccountID: ownerAccountID, RoomID: "voice:" + channelID, MediaSessionID: "session-a", PublicationGeneration: 4,
	}}
	watcher := presence.Watcher{LeaseID: viewerLeaseID, AccountID: viewerAccountID}
	service, err := New(Dependencies{Authority: authorityStub{}, Publications: publicationStub{publication: publication},
		Watchers: watcherStoreStub{watchers: []presence.Watcher{watcher}}, Audience: &audienceStub{watchers: []presence.Watcher{watcher}},
		Sequences: sequenceStub{}, Publisher: panickingPublisher{}})
	if err != nil {
		t.Fatal(err)
	}
	func() {
		defer func() {
			if recover() == nil {
				t.Error("publisher panic was swallowed")
			}
		}()
		_ = service.Publish(context.Background(), Principal{AccountID: ownerAccountID}, ownerLeaseID, validEnvelope())
	}()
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
			values := m.Data.(metricdata.Sum[int64])
			for _, point := range values.DataPoints {
				label, _ := point.Attributes.Value("outcome")
				got[label.AsString()] += point.Value
			}
		}
	}
	if len(got) != 1 || got["unavailable"] != 1 {
		t.Fatalf("panic outcomes: %v", got)
	}
}
