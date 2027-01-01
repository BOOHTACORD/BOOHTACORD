package migrate

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errInterrupt = errors.New("stop after 0056")

type interruptedPool struct{ *pgxpool.Pool }

func (p interruptedPool) Begin(ctx context.Context) (pgx.Tx, error) {
	tx, err := p.Pool.Begin(ctx)
	return interruptedTx{tx}, err
}

type interruptedTx struct{ pgx.Tx }

func (tx interruptedTx) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	return stopAfterSupport(ctx, tx.Tx, sql, args...)
}

func stopAfterSupport(ctx context.Context, db Executor, sql string, args ...any) (pgconn.CommandTag, error) {
	tag, err := db.Exec(ctx, sql, args...)
	if err == nil && strings.Contains(sql, "CREATE OR REPLACE FUNCTION consent_product_support_message()") {
		return tag, errInterrupt
	}
	return tag, err
}

func TestInterruptedReplayPreservesServiceGuard(t *testing.T) {
	ctx := context.Background()
	db := newMigrationTestPool(t)
	if err := Run(ctx, db); err != nil {
		t.Fatal(err)
	}
	requireOrdinaryDelete(t, db)
	reader, err := db.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Release()
	if err := Run(ctx, interruptedPool{db}); !errors.Is(err, errInterrupt) {
		t.Fatalf("fault not reached: %v", err)
	}
	id := ordinaryGuardUser(t, db)
	var deleted string
	if err := reader.QueryRow(ctx, "DELETE FROM users WHERE id=$1 RETURNING id::text", id).Scan(&deleted); err != nil || deleted != id {
		t.Fatalf("ordinary delete suppressed after interruption: %v", err)
	}
	_, err = reader.Exec(ctx, "DELETE FROM users WHERE id=(SELECT account_id FROM support_product_identity)")
	var denied *pgconn.PgError
	if !errors.As(err, &denied) || denied.Code != "42501" {
		t.Fatal("service identity was not protected")
	}
	if err := Run(ctx, db); err != nil {
		t.Fatal(err)
	}
	requireOrdinaryDelete(t, db)
}

func TestConcurrentMigrationStartup(t *testing.T) {
	ctx := context.Background()
	db := newMigrationTestPool(t)
	start := make(chan struct{})
	result := make(chan error, 2)
	for range 2 {
		go func() { <-start; result <- Run(ctx, db) }()
	}
	close(start)
	for range 2 {
		if err := <-result; err != nil {
			t.Errorf("concurrent startup: %v", err)
		}
	}
	if !t.Failed() {
		requireOrdinaryDelete(t, db)
	}
}
