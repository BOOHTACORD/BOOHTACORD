package observedependencies

import (
	"context"
	"sync"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"
	presence "voice-platform/backend/internal/media/snapshot_livekit_presence"
)

type snapshotObservation struct {
	mu          sync.Mutex
	lastGood    *presence.Snapshot
	collectedAt int64
	attempted   bool
}

func (state *snapshotObservation) observe(snapshot presence.Snapshot, err error, at time.Time) {
	state.mu.Lock()
	defer state.mu.Unlock()
	state.attempted = true
	if err != nil {
		state.collectedAt = 0
		return
	}
	state.lastGood = &snapshot
	state.collectedAt = at.Unix()
}

func (state *snapshotObservation) current() (*presence.Snapshot, int64, bool) {
	state.mu.Lock()
	defer state.mu.Unlock()
	if state.lastGood == nil {
		return nil, state.collectedAt, state.attempted
	}
	snapshot := *state.lastGood
	return &snapshot, state.collectedAt, state.attempted
}

var livekitSnapshot snapshotObservation

func init() {
	meter := otel.Meter("boohtacord/dependencies")
	gauge, _ := meter.Int64ObservableGauge("boohtacord.incident.livekit.snapshot", metric.WithDescription("Last good on-demand LiveKit snapshot; require its own fresh collected_at marker."))
	collectedAt, _ := meter.Int64ObservableGauge("boohtacord.incident.livekit.snapshot.collected_at", metric.WithUnit("s"), metric.WithDescription("Latest successful snapshot time; zero if the latest attempt failed, absent before an attempt."))
	_, _ = meter.RegisterCallback(func(_ context.Context, observer metric.Observer) error {
		snapshot, at, attempted := livekitSnapshot.current()
		if attempted {
			observer.ObserveInt64(collectedAt, at)
		}
		if snapshot != nil {
			observer.ObserveInt64(gauge, int64(snapshot.Participants), metric.WithAttributes(attribute.String("stat", "participants")))
			observer.ObserveInt64(gauge, int64(snapshot.Streams), metric.WithAttributes(attribute.String("stat", "streams")))
			observer.ObserveInt64(gauge, int64(snapshot.ScreenStreams), metric.WithAttributes(attribute.String("stat", "screen_streams")))
		}
		return nil
	}, gauge, collectedAt)
}

func ExportSnapshot(snapshot presence.Snapshot, err error) {
	livekitSnapshot.observe(snapshot, err, time.Now())
}
