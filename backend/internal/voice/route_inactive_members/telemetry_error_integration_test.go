package routeinactivemembers

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
)

func TestAFKFailedTransactionIsCountedWithoutClaimingARevocation(t *testing.T) {
	pool := newRouteFixture(t)
	reader := afkMetricReader(t)
	ctx := context.Background()
	user, category, source, target, lease := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	login := "qa_afk_" + user[:8]
	digest := make([]byte, 32)
	for _, seed := range []struct {
		query string
		args  []any
	}{
		{`INSERT INTO users(id,login,display_name,password_hash,role) VALUES($1,$2,$2,'test-only','MEMBER')`, []any{user, login}},
		{`INSERT INTO categories(id,name,position) VALUES($1,'AFK QA',0)`, []any{category}},
		{`INSERT INTO channels(id,category_id,name,kind,position) VALUES($1,$3,'Source','VOICE',0),($2,$3,'AFK','VOICE',1)`, []any{source, target, category}},
		{`UPDATE guild_settings SET afk_channel_id=$1,afk_timeout_seconds=60 WHERE singleton=TRUE`, []any{target}},
		{`INSERT INTO sessions(token_digest,user_id) VALUES($1,$2)`, []any{digest, user}},
		{`INSERT INTO voice_leases(id,user_id,channel_id,session_token_digest) VALUES($1,$2,$3,$4)`, []any{lease, user, source, digest}},
		{`ALTER TABLE voice_sfu_revocations ADD CONSTRAINT qa_reject CHECK (false) NOT VALID`, nil},
	} {
		if _, err := pool.Exec(ctx, seed.query, seed.args...); err != nil {
			t.Fatal("prepare isolated fixture:", err)
		}
	}
	hub := eventhub.New(8)
	subscription := hub.SubscribeAccountAt(user, eventhub.Event{}, time.Now().Add(-2*time.Minute))
	defer subscription.Close()
	moved, err := New(pool, hub).RouteInactive(ctx)
	if err == nil || moved != 0 {
		t.Fatalf("moved=%d; expected failed transaction", moved)
	}
	var stillActive bool
	if err := pool.QueryRow(ctx, `SELECT revoked_at IS NULL FROM voice_leases WHERE id=$1`, lease).Scan(&stillActive); err != nil {
		t.Fatal(err)
	}
	if !stillActive {
		t.Fatal("failed transaction must not revoke the lease")
	}
	assertAFKMetric(t, reader, "lease_revoked", 0)
	assertAFKMetric(t, reader, "error", 1)
}
