package dispatchdelivery

import (
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	"testing"
	"time"
	control "voice-platform/backend/internal/notifications/control_delivery"
	plan "voice-platform/backend/internal/notifications/plan_delivery"
	p "voice-platform/backend/internal/notifications/preferences"
	reader "voice-platform/backend/internal/notifications/read_delivery_context"
	fixture "voice-platform/backend/internal/notifications/test_scenario"
)

func planned(t *testing.T) (*pgxpool.Pool, Store, Job, reader.Scope, time.Time) {
	t.Helper()
	ctx := context.Background()
	pool := fixture.New(t)
	scope := fixture.Scope(t, pool)
	fixture.Enable(t, pool, fixture.Recipient, p.ModeMentions)
	fixture.AddDevice(t, pool, fixture.Recipient)
	if err := control.New(pool).Configure(ctx, true); err != nil {
		t.Fatal(err)
	}
	messageID := fixture.AddDirect(t, pool, nil)
	var due time.Time
	if err := pool.QueryRow(ctx, `SELECT due_at FROM notification_outbox WHERE message_id=$1`, messageID).Scan(&due); err != nil {
		t.Fatal("read persisted notification due time", err)
	}
	// The outbox clock comes from PostgreSQL, which may run in a VM. Advance
	// the test's logical clock relative to the persisted due time.
	now := due.UTC().Add(2 * time.Second)
	planner := plan.New(pool)
	in, found, err := planner.Claim(ctx, now)
	if err != nil || !found {
		var count int
		var databaseTime time.Time
		_ = pool.QueryRow(ctx, `SELECT count(*),clock_timestamp() FROM notification_outbox`).Scan(&count, &databaseTime)
		t.Fatalf("intent claim: found=%t err=%v rows=%d database_delta=%s", found, err, count, databaseTime.Sub(now))
	}
	result, err := planner.Page(ctx, in, scope, now)
	if err != nil {
		t.Fatal(err)
	}
	store := New(pool)
	job, found, err := store.Claim(ctx, now.Add(time.Second))
	if err != nil || !found {
		var count int
		var suppressed string
		_ = pool.QueryRow(ctx, `SELECT count(*) FROM notification_deliveries`).Scan(&count)
		_ = pool.QueryRow(ctx, `SELECT COALESCE(string_agg(reason,',' ORDER BY reason),'') FROM notification_counters WHERE metric='suppressed'`).Scan(&suppressed)
		t.Fatalf("delivery claim: found=%t err=%v planned=%d rows=%d suppressed=%s", found, err, result.Created, count, suppressed)
	}
	return pool, store, job, scope, now.Add(time.Second)
}
func state(t *testing.T, pool *pgxpool.Pool, id string, want string) {
	t.Helper()
	var got string
	var pending, actual int
	if err := pool.QueryRow(context.Background(), `SELECT state FROM notification_deliveries WHERE id=$1`, id).Scan(&got); err != nil || got != want {
		t.Fatal(got, want, err)
	}
	if err := pool.QueryRow(context.Background(), `SELECT delivery_pending,(SELECT count(*)FROM notification_deliveries WHERE state IN('pending','claimed','retry')) FROM notification_runtime_policy`).Scan(&pending, &actual); err != nil || pending != actual {
		t.Fatal("counter drift", pending, actual, err)
	}
}
