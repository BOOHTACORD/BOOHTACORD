//go:build tracing_runtime

package routeinactivemembers

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
)

func afkRuntimeFixture(t *testing.T, pool *pgxpool.Pool) (*eventhub.Hub, func()) {
	t.Helper()
	ctx := context.Background()
	user, category, source, target, lease := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	login, digest := "qa_afk_"+user[:8], make([]byte, 32)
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
	} {
		if _, err := pool.Exec(ctx, seed.query, seed.args...); err != nil {
			t.Fatal("prepare isolated fixture:", err)
		}
	}
	hub := eventhub.New(8)
	subscription := hub.SubscribeAccountAt(user, eventhub.Event{}, time.Now().Add(-2*time.Minute))
	return hub, func() { subscription.Close() }
}
