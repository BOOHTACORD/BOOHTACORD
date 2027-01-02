package testscenario

import (
	"context"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"testing"
	"time"
)

func AddText(t testing.TB, pool *pgxpool.Pool, mentions []string) string {
	t.Helper()
	id := uuid.NewString()
	if mentions == nil {
		mentions = []string{}
	}
	_, err := pool.Exec(context.Background(), `INSERT INTO messages(id,channel_id,author_id,client_message_id,body,mention_user_ids)VALUES($1,$2,$3,$4,'Synthetic',$5::uuid[])`, id, Channel, Author, uuid.NewString(), mentions)
	if err != nil {
		t.Fatal(err)
	}
	return id
}
func AddDirect(t testing.TB, pool *pgxpool.Pool, mentions []string) string {
	t.Helper()
	id := uuid.NewString()
	if mentions == nil {
		mentions = []string{}
	}
	_, err := pool.Exec(context.Background(), `INSERT INTO direct_message_messages(id,direct_message_id,author_id,client_message_id,body,mention_user_ids)VALUES($1,$2,$3,$4,'Synthetic',$5::uuid[])`, id, Direct, Author, uuid.NewString(), mentions)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func WaitDelivery(t testing.TB, pool *pgxpool.Pool, state, reason string, attempts int) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	var gotState, gotReason string
	var gotAttempts int
	for ctx.Err() == nil {
		var pending, actual int
		err := pool.QueryRow(ctx, `SELECT d.state,d.reason,d.attempts,p.delivery_pending,
 (SELECT count(*) FROM notification_deliveries WHERE state IN ('pending','claimed','retry'))
 FROM notification_deliveries d CROSS JOIN notification_runtime_policy p`).Scan(&gotState, &gotReason, &gotAttempts, &pending, &actual)
		if err == nil && gotState == state && gotReason == reason && gotAttempts == attempts {
			if pending != actual {
				t.Fatal("notification delivery counter drift")
			}
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("durable delivery state %q / %q / %d; expected %q / %q / %d", gotState, gotReason, gotAttempts, state, reason, attempts)
}

func WaitAcceptedCount(t testing.TB, pool *pgxpool.Pool, expected int) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	for ctx.Err() == nil {
		var accepted, attempts, pending, total int
		err := pool.QueryRow(ctx, `SELECT count(*) FILTER(WHERE state='accepted_by_provider'),coalesce(sum(attempts),0),
 count(*) FILTER(WHERE state IN('pending','retry','claimed')),count(*) FROM notification_deliveries`).Scan(&accepted, &attempts, &pending, &total)
		if err == nil && accepted == expected && attempts == expected && pending == 0 && total == expected {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("expected %d independent provider acceptances", expected)
}

// DatabaseNow anchors claim tests to the same clock that sets notification_outbox.due_at.
// The host and the disposable PostgreSQL VM may disagree by several seconds.
func DatabaseNow(t testing.TB, pool *pgxpool.Pool) time.Time {
	t.Helper()
	var now time.Time
	if err := pool.QueryRow(t.Context(), "SELECT clock_timestamp()").Scan(&now); err != nil {
		t.Fatal(err)
	}
	return now.UTC()
}
