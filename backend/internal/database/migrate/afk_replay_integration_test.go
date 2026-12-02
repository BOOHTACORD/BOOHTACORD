package migrate

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func seedAFKReplayLease(t *testing.T, db *pgxpool.Pool) uuid.UUID {
	t.Helper()
	ctx := context.Background()
	user, category, channel, lease := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	digest := make([]byte, 32)
	statements := []struct {
		query string
		args  []any
	}{
		{`INSERT INTO users (id,login,display_name,password_hash,role) VALUES ($1,'afkreplay','AFK replay','test','MEMBER')`, []any{user}},
		{`INSERT INTO sessions (token_digest,user_id) VALUES ($1,$2)`, []any{digest, user}},
		{`INSERT INTO categories (id,name,position) VALUES ($1,'AFK replay',0)`, []any{category}},
		{`INSERT INTO channels (id,category_id,name,kind,position) VALUES ($1,$2,'AFK','VOICE',0)`, []any{channel, category}},
		{`INSERT INTO voice_leases (id,user_id,channel_id,session_token_digest,revoked_at,revocation_reason) VALUES ($1,$2,$3,$4,now(),'AFK_MOVE')`, []any{lease, user, channel, digest}},
	}
	for _, statement := range statements {
		if _, err := db.Exec(ctx, statement.query, statement.args...); err != nil {
			t.Fatal("seed synthetic AFK lease:", err)
		}
	}
	return lease
}

func TestMigrationReplayPreservesAFKMoveLeases(t *testing.T) {
	db := newMigrationTestPool(t)
	ctx := context.Background()
	applyMigrationPrefix(t, db, "0068")
	lease := seedAFKReplayLease(t, db)
	if err := Run(ctx, db); err != nil {
		t.Fatal("upgrade migrations with an AFK lease:", err)
	}
	var recoveryTable bool
	if err := db.QueryRow(ctx, `SELECT to_regclass('voice_recovery_intents') IS NOT NULL`).Scan(&recoveryTable); err != nil || !recoveryTable {
		t.Fatalf("new migration table missing: exists=%t err=%v", recoveryTable, err)
	}
	if err := Run(ctx, db); err != nil {
		t.Fatal("replay migrations with an AFK lease:", err)
	}
	var reason string
	if err := db.QueryRow(ctx, `SELECT revocation_reason FROM voice_leases WHERE id=$1`, lease).Scan(&reason); err != nil {
		t.Fatal("read synthetic lease:", err)
	}
	if reason != "AFK_MOVE" {
		t.Fatalf("lease reason = %q, want AFK_MOVE", reason)
	}
}

func TestMigrationReplayDoesNotBypassUnknownConstraints(t *testing.T) {
	db := newMigrationTestPool(t)
	ctx := context.Background()
	applyMigrationPrefix(t, db, "0068")
	if _, err := db.Exec(ctx, `ALTER TABLE voice_leases DROP CONSTRAINT voice_leases_revocation_reason_check,
        ADD CONSTRAINT voice_leases_revocation_reason_check CHECK (revocation_reason IN ('AFK_MOVE', 'TRANSFER'))`); err != nil {
		t.Fatal("set synthetic unrecognized constraint:", err)
	}
	lease := seedAFKReplayLease(t, db)
	err := Run(ctx, db)
	if err == nil || !strings.Contains(err.Error(), "0015_extend_voice_lease_revocation_reasons.sql") {
		t.Fatalf("expected the unknown schema to fail at migration 0015, got %v", err)
	}
	var reason string
	if err := db.QueryRow(ctx, `SELECT revocation_reason FROM voice_leases WHERE id=$1`, lease).Scan(&reason); err != nil || reason != "AFK_MOVE" {
		t.Fatalf("synthetic lease changed: reason=%q err=%v", reason, err)
	}
}
