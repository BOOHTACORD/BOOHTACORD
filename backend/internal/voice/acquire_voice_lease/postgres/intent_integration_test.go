package acquirevoiceleasepostgres

import (
	"context"
	"crypto/sha256"
	"errors"
	"sync"
	"testing"

	"github.com/google/uuid"
	acquire "voice-platform/backend/internal/voice/acquire_voice_lease"
	release "voice-platform/backend/internal/voice/release_voice_lease"
	releasepg "voice-platform/backend/internal/voice/release_voice_lease/postgres"
)

func TestRecoveryIntentReplayAndCancellation(t *testing.T) {
	pool := newVoiceFixture(t)
	ctx := context.Background()
	user, category, channel := uuid.NewString(), uuid.NewString(), uuid.NewString()
	digest := sha256.Sum256([]byte("synthetic recovery intent"))
	other := sha256.Sum256([]byte("synthetic other session"))
	for _, seed := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users (id,login,display_name,password_hash,role) VALUES ($1,'qa_intent','QA','test','MEMBER')`, []any{user}},
		{`INSERT INTO sessions (token_digest,user_id) VALUES ($1,$2),($3,$2)`, []any{digest[:], user, other[:]}},
		{`INSERT INTO categories (id,name,position) VALUES ($1,'Intent',0)`, []any{category}},
		{`INSERT INTO channels (id,category_id,name,kind,position) VALUES ($1,$2,'Voice','VOICE',0)`, []any{channel, category}},
	} {
		if _, err := pool.Exec(ctx, seed.sql, seed.args...); err != nil {
			t.Fatal(err)
		}
	}
	repo := New(NewPoolDatabase(pool))
	releaseRepo := releasepg.New(releasepg.NewPoolDatabase(pool))
	id := uuid.NewString()
	input := acquire.Input{ActorID: user, ChannelID: channel, SessionDigest: digest, IntentID: id}
	first, err := repo.Acquire(ctx, acquire.Request{ID: uuid.NewString(), Input: input})
	if err != nil || first.ID == id {
		t.Fatalf("first acquire: %v", err)
	}
	again, err := repo.Acquire(ctx, acquire.Request{ID: uuid.NewString(), Input: input})
	if err != nil || again.ID != first.ID || again.Transferred {
		t.Fatalf("same intent replay: %v", err)
	}
	foreign := input
	foreign.SessionDigest = other
	if _, err := repo.Acquire(ctx, acquire.Request{ID: uuid.NewString(), Input: foreign}); err == nil {
		t.Fatal("foreign session reused intent")
	}
	if err := releaseRepo.Release(ctx, release.Input{ActorID: user, LeaseID: id, SessionDigest: digest, IntentChannelID: channel}); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.Acquire(ctx, acquire.Request{ID: uuid.NewString(), Input: input}); !errors.Is(err, acquire.ErrIntentCancelled) {
		t.Fatalf("cancelled replay: %v", err)
	}

	delayed := uuid.NewString()
	if err := releaseRepo.Release(ctx, release.Input{ActorID: user, LeaseID: delayed, SessionDigest: digest, IntentChannelID: channel}); err != nil {
		t.Fatal(err)
	}
	input.IntentID = delayed
	if _, err := repo.Acquire(ctx, acquire.Request{ID: uuid.NewString(), Input: input}); !errors.Is(err, acquire.ErrIntentCancelled) {
		t.Fatalf("late acquire after cancel: %v", err)
	}
	// The same account lock must serialize a delayed acquisition and cancellation.
	for i := 0; i < 10; i++ {
		intent := uuid.NewString()
		attempt := input
		attempt.IntentID = intent
		start := make(chan struct{})
		var wg sync.WaitGroup
		var acquireErr, cancelErr error
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-start
			_, acquireErr = repo.Acquire(ctx, acquire.Request{ID: uuid.NewString(), Input: attempt})
		}()
		go func() {
			defer wg.Done()
			<-start
			cancelErr = releaseRepo.Release(ctx, release.Input{ActorID: user, LeaseID: intent, SessionDigest: digest, IntentChannelID: channel})
		}()
		close(start)
		wg.Wait()
		if cancelErr != nil || (acquireErr != nil && !errors.Is(acquireErr, acquire.ErrIntentCancelled)) {
			t.Fatalf("race: %v %v", acquireErr, cancelErr)
		}
	}
	var active int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM voice_leases WHERE user_id=$1 AND revoked_at IS NULL`, user).Scan(&active); err != nil || active != 0 {
		t.Fatalf("active leases: %d %v", active, err)
	}
}
