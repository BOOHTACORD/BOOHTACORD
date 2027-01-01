package connectsession

import (
	"context"
	"fmt"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket/wsjson"
	auth "voice-platform/backend/internal/identity/authenticate_session"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
)

type budgetJournal struct {
	*replayJournal
	check func(context.Context) error
}

func (j budgetJournal) Authorize(ctx context.Context, _ string, _ eventhub.Event) (bool, error) {
	return true, j.check(ctx)
}

func TestReplayDatabaseBudget(t *testing.T) {
	pool := newConnectionFixture(t)
	for _, delay := range []int{0, 5} {
		for _, count := range []int{1, 100, 512} {
			t.Run(fmt.Sprintf("%dms/%d", delay, count), func(t *testing.T) {
				var queries atomic.Int32
				check := func(ctx context.Context) error {
					queries.Add(1)
					_, err := pool.Exec(ctx, "SELECT pg_sleep($1)", float64(delay)/1000)
					return err
				}
				events := make([]eventhub.Event, count)
				for i := range events {
					events[i] = eventhub.Event{Kind: "channel.updated", EventID: fmt.Sprint(i)}
				}
				hub := eventhub.New(8)
				hub.SetJournal(budgetJournal{&replayJournal{events: events}, check})
				validate := authenticatorFunc(func(ctx context.Context, _ string) (auth.Principal, error) {
					return auth.Principal{AccountID: "44444444-4444-4444-8444-444444444444"}, check(ctx)
				})
				conn, stop := openReplaySocket(t, hub, validate)
				defer stop()
				ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
				defer cancel()
				started := time.Now()
				delivered := 0
				resync := false
				var ready time.Duration
				defer func() {
					t.Logf("ready=%s elapsed=%s SQL=%d delivered=%d resync=%t", ready, time.Since(started), queries.Load(), delivered, resync)
				}()
				for {
					var event Event
					if err := wsjson.Read(ctx, conn, &event); err != nil {
						t.Fatal(err)
					}
					switch event.Kind {
					case "connection.ready":
						ready = time.Since(started)
					case "connection.resync_required":
						resync = true
					case "channel.updated":
						if resync || event.EventID != fmt.Sprint(delivered) {
							t.Fatal("out of order or post-resync event")
						}
						delivered++
					case "presence.snapshot":
						if ready == 0 || time.Since(started) >= 5*time.Second || (!resync && delivered != count) {
							t.Fatal("incomplete handshake")
						}
						if queries.Load() < int32(2*delivered+1) {
							t.Fatal("lost access checks")
						}
						if delay == 5 && count == 512 && !resync {
							t.Fatal("expected bounded resync")
						}
						if count == 1 && resync {
							t.Fatal("unnecessary resync")
						}
						return
					}
				}
			})
		}
	}
}
