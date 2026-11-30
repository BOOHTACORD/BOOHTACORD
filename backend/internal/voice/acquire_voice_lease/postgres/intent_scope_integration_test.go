package acquirevoiceleasepostgres

import (
	"context"
	"crypto/sha256"
	"errors"
	"testing"

	"github.com/google/uuid"
	acquire "voice-platform/backend/internal/voice/acquire_voice_lease"
	release "voice-platform/backend/internal/voice/release_voice_lease"
	releasepg "voice-platform/backend/internal/voice/release_voice_lease/postgres"
)

func TestIntentCancellationCannotAffectAnotherAccount(t *testing.T) {
	pool := newVoiceFixture(t)
	ctx := context.Background()
	a, b, category, channel := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	da, db := sha256.Sum256([]byte("account-a")), sha256.Sum256([]byte("account-b"))
	for _, seed := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users (id,login,display_name,password_hash,role) VALUES ($1,'qa_a','A','test','MEMBER'),($2,'qa_b','B','test','MEMBER')`, []any{a, b}},
		{`INSERT INTO sessions (token_digest,user_id) VALUES ($1,$2),($3,$4)`, []any{da[:], a, db[:], b}},
		{`INSERT INTO categories (id,name,position) VALUES ($1,'Scope',0)`, []any{category}},
		{`INSERT INTO channels (id,category_id,name,kind,position) VALUES ($1,$2,'Voice','VOICE',0)`, []any{channel, category}},
	} {
		if _, err := pool.Exec(ctx, seed.sql, seed.args...); err != nil {
			t.Fatal(err)
		}
	}
	intent := uuid.NewString()
	repo := New(NewPoolDatabase(pool))
	lease, err := repo.Acquire(ctx, acquire.Request{ID: uuid.NewString(), Input: acquire.Input{ActorID: a, ChannelID: channel, SessionDigest: da, IntentID: intent}})
	if err != nil {
		t.Fatal(err)
	}
	other, err := repo.Acquire(ctx, acquire.Request{ID: uuid.NewString(), Input: acquire.Input{ActorID: b, ChannelID: channel, SessionDigest: db, IntentID: intent}})
	if err != nil || other.ID == lease.ID {
		t.Fatalf("same intent in another account must be isolated: %v", err)
	}
	releases := releasepg.New(releasepg.NewPoolDatabase(pool))
	wrongChannel := uuid.NewString()
	if _, err := pool.Exec(ctx, `INSERT INTO channels (id,category_id,name,kind,position) VALUES ($1,$2,'Other voice','VOICE',1)`, wrongChannel, category); err != nil {
		t.Fatal(err)
	}
	if err := releases.Release(ctx, release.Input{ActorID: a, LeaseID: intent, SessionDigest: da, IntentChannelID: wrongChannel}); !errors.Is(err, release.ErrIntentUnavailable) {
		t.Fatalf("wrong channel cancellation: %v", err)
	}
	if _, err := repo.Acquire(ctx, acquire.Request{ID: uuid.NewString(), Input: acquire.Input{ActorID: a, ChannelID: wrongChannel, SessionDigest: da, IntentID: intent}}); !errors.Is(err, acquire.ErrInvalidInput) {
		t.Fatalf("intent replay changed channel: %v", err)
	}
	if err := releases.Release(ctx, release.Input{ActorID: a, LeaseID: intent, SessionDigest: db, IntentChannelID: channel}); !errors.Is(err, release.ErrIntentUnavailable) {
		t.Fatalf("foreign session cancellation: %v", err)
	}
	if err := releases.Release(ctx, release.Input{ActorID: b, LeaseID: intent, SessionDigest: db, IntentChannelID: channel}); err != nil {
		t.Fatal(err)
	}
	var active bool
	if err := pool.QueryRow(ctx, `SELECT revoked_at IS NULL FROM voice_leases WHERE id=$1`, lease.ID).Scan(&active); err != nil || !active {
		t.Fatalf("foreign cancellation affected lease: %v", err)
	}
	replay, err := repo.Acquire(ctx, acquire.Request{ID: uuid.NewString(), Input: acquire.Input{ActorID: a, ChannelID: channel, SessionDigest: da, IntentID: intent}})
	if err != nil || replay.ID != lease.ID {
		t.Fatalf("owner replay failed: %v", err)
	}
}
