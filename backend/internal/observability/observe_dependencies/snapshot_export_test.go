package observedependencies

import (
	"errors"
	"testing"
	"time"
	presence "voice-platform/backend/internal/media/snapshot_livekit_presence"
)

func TestSnapshotObservationBindsFreshnessToTheLatestResult(t *testing.T) {
	var state snapshotObservation
	if _, _, attempted := state.current(); attempted {
		t.Fatal("unobserved snapshot must not report a timestamp")
	}
	first := presence.Snapshot{Participants: 2, Streams: 3, ScreenStreams: 1}
	at := time.Unix(100, 0)
	state.observe(first, nil, at)
	snapshot, marker, attempted := state.current()
	if snapshot == nil || *snapshot != first || marker != 100 || !attempted {
		t.Fatalf("first observation = %v %d %t", snapshot, marker, attempted)
	}
	state.observe(presence.Snapshot{}, errors.New("test outage"), at.Add(time.Second))
	snapshot, marker, attempted = state.current()
	if snapshot == nil || *snapshot != first || marker != 0 || !attempted {
		t.Fatalf("failed observation must preserve last good counts but clear freshness: %v %d %t", snapshot, marker, attempted)
	}
	state.observe(presence.Snapshot{}, nil, at.Add(2*time.Second))
	snapshot, marker, attempted = state.current()
	if snapshot == nil || *snapshot != (presence.Snapshot{}) || marker != 102 || !attempted {
		t.Fatalf("fresh measured zero must be distinct from failure: %v %d %t", snapshot, marker, attempted)
	}
}
