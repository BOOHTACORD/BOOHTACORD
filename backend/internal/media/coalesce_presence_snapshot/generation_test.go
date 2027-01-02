package coalescepresencesnapshot

import (
	"context"
	"errors"
	"testing"
	"time"
)

type outcomes chan string

func (o outcomes) ObserveVoicePresenceGate(outcome string) {
	if outcome == "started" || outcome == "shared" {
		o <- outcome
	}
}

func TestReplacementCannotJoinOrBeEvictedByAnOlderFetch(t *testing.T) {
	for _, mode := range []string{"old-first", "new-first", "abandoned"} {
		t.Run(mode, func(t *testing.T) {
			started := make(chan chan Snapshot, 3)
			events := make(outcomes, 4)
			stop := make(chan struct{})
			defer close(stop)
			g := New(sourceFunc(func(ctx context.Context, _ []string) (Snapshot, error) {
				result := make(chan Snapshot, 1)
				started <- result
				select {
				case data := <-result:
					return data, nil // a late success even after cancellation
				case <-stop:
					return nil, context.Canceled
				}
			}), events)
			g.now = func() time.Time { return time.Unix(1, 0) }
			read := func(ctx context.Context, want string) chan Snapshot {
				result := make(chan Snapshot, 1)
				go func() { data, _ := g.SnapshotRooms(ctx, []string{"room"}); result <- data }()
				var got string
				select {
				case got = <-events:
				case <-time.After(2 * time.Second):
					t.Fatal("reader stuck on abandoned call")
				}
				if got != want {
					t.Fatalf("got %s, want %s", got, want)
				}
				return result
			}
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			first := read(ctx, "started")
			a := <-started
			_, key := canonicalScope([]string{"room"})
			g.mu.Lock()
			done := g.pending[key].done
			g.mu.Unlock()
			if mode == "abandoned" {
				cancel()
				<-first
			} else {
				g.Invalidate()
			}
			second := read(context.Background(), "started")
			b := <-started
			if mode == "old-first" {
				a <- Snapshot{"old": nil}
				<-done
			}
			shared := read(context.Background(), "shared")
			b <- Snapshot{"new": nil}
			for _, result := range []chan Snapshot{second, shared} {
				if _, ok := (<-result)["new"]; !ok {
					t.Fatal("old result reached new reader")
				}
			}
			if mode != "old-first" {
				a <- Snapshot{"old": nil}
				<-done
			}
			cached, err := g.SnapshotRooms(context.Background(), []string{"room"})
			if _, ok := cached["new"]; !ok || err != nil {
				t.Fatal("stale cache")
			}
		})
	}
}

func TestGenerationChangesCannotBypassActiveBudget(t *testing.T) {
	release := make(chan struct{})
	defer close(release)
	events := make(outcomes, MaxActiveScopes+1)
	g := New(sourceFunc(func(context.Context, []string) (Snapshot, error) {
		<-release
		return nil, nil
	}), events)
	for range MaxActiveScopes {
		go g.SnapshotRooms(context.Background(), []string{"room"})
		if <-events != "started" {
			t.Fatal("retired generation shared")
		}
		g.Invalidate()
	}
	result := make(chan error, 1)
	go func() { _, err := g.SnapshotRooms(context.Background(), []string{"room"}); result <- err }()
	select {
	case err := <-result:
		if !errors.Is(err, ErrOverloaded) {
			t.Fatal("budget not enforced")
		}
	case <-events:
		t.Fatal("unbounded source calls")
	}
}
