package connectsession

import (
	"context"
	"errors"
	"net/http"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	auth "voice-platform/backend/internal/identity/authenticate_session"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
)

func TestSessionRecheckStopsOnParentCancellation(t *testing.T) {
	hub := eventhub.New(8)
	sub := hub.SubscribeAccount("account", eventhub.Event{})
	defer sub.Close(eventhub.Event{})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	validate := authenticatorFunc(func(check context.Context, _ string) (auth.Principal, error) {
		cancel()
		select {
		case <-check.Done():
			return auth.Principal{}, check.Err()
		case <-time.After(time.Second):
			t.Fatal("session check outlived handshake")
		}
		return auth.Principal{}, nil
	})
	if privateEventSessionValid(ctx, validate, &http.Cookie{}, sub) {
		t.Fatal("cancelled session accepted")
	}
}

func TestRevocationMidReplayStopsDelivery(t *testing.T) {
	hub := eventhub.New(8)
	events := []eventhub.Event{{Kind: "channel.updated", EventID: "first"}, {Kind: "channel.updated", EventID: "second"}}
	var revoked atomic.Bool
	hub.SetJournal(budgetJournal{&replayJournal{events: events}, func(ctx context.Context) error {
		revoked.Store(true)
		return nil
	}})
	validate := authenticatorFunc(func(context.Context, string) (auth.Principal, error) {
		if revoked.Load() {
			return auth.Principal{}, errors.New("revoked")
		}
		return auth.Principal{AccountID: "44444444-4444-4444-8444-444444444444"}, nil
	})
	conn, stop := openReplaySocket(t, hub, validate)
	defer stop()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	for _, kind := range []string{"connection.ready", "channel.updated"} {
		var event Event
		if err := wsjson.Read(ctx, conn, &event); err != nil || event.Kind != kind {
			t.Fatalf("expected %s, error %v", kind, err)
		}
	}
	var extra Event
	if err := wsjson.Read(ctx, conn, &extra); websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Fatal("delivery did not stop on revocation")
	}
}
