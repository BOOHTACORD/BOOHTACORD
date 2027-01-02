package migrate

import (
	"bytes"
	"context"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"fmt"
	"path"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

//go:embed migrations/*.sql
var files embed.FS

type Executor interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

type Database interface {
	Begin(context.Context) (pgx.Tx, error)
}

// Hold one transaction-scoped lock through the complete ordered replay. In
// particular, the temporary definition in 0056 must never commit without 0065.
func Run(ctx context.Context, database Database) error {
	return pgx.BeginFunc(ctx, database, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(3360065)"); err != nil {
			return fmt.Errorf("serialize migrations: %w", err)
		}
		return applyMigrations(ctx, tx)
	})
}

func applyMigrations(context context.Context, executor Executor) error {
	entries, err := files.ReadDir("migrations")
	if err != nil {
		return fmt.Errorf("list migrations: %w", err)
	}
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		filename := path.Join("migrations", entry.Name())
		statement, err := files.ReadFile(filename)
		if err != nil {
			return fmt.Errorf("read %s: %w", filename, err)
		}
		if _, err := executor.Exec(context, replaySafeStatement(filename, statement)); err != nil {
			return fmt.Errorf("apply %s: %w", filename, err)
		}
	}
	return nil
}

const legacyRevocationMigration = "migrations/0015_extend_voice_lease_revocation_reasons.sql"
const legacyRevocationSHA256 = "90ff2e62632e8d1130220ffb680c7027f7df6a69f5a9ad1b63e3f0a2fb19ec0b"

// Replay must not replace the exact newer validated AFK constraint with an older one.
// Unknown historical files and schemas retain their original execution behavior.
func replaySafeStatement(filename string, statement []byte) string {
	if filename != legacyRevocationMigration {
		return string(statement)
	}
	normalized := bytes.ReplaceAll(statement, []byte("\r\n"), []byte("\n"))
	digest := sha256.Sum256(normalized)
	if hex.EncodeToString(digest[:]) != legacyRevocationSHA256 {
		return string(statement)
	}
	return `DO $migration_guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'voice_leases'::regclass
      AND conname = 'voice_leases_revocation_reason_check'
      AND contype = 'c' AND convalidated
      AND pg_get_constraintdef(oid) = $expected$CHECK ((revocation_reason = ANY (ARRAY['TRANSFER'::text, 'KICK'::text, 'CHANNEL_CLOSED'::text, 'SESSION_REVOKED'::text, 'BANNED'::text, 'LOGOUT'::text, 'VOLUNTARY_LEAVE'::text, 'AFK_MOVE'::text])))$expected$
  ) THEN
    RETURN;
  END IF;
` + string(statement) + `
END;
$migration_guard$;`
}
