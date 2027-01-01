package migrate

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type fakeExecutor struct {
	pgx.Tx
	locked     bool
	committed  bool
	statements []string
}

func (executor *fakeExecutor) Exec(_ context.Context, statement string, _ ...any) (pgconn.CommandTag, error) {
	if !executor.locked && statement == "SELECT pg_advisory_xact_lock(3360065)" {
		executor.locked = true
		return pgconn.NewCommandTag("SELECT 1"), nil
	}
	executor.statements = append(executor.statements, statement)
	return pgconn.NewCommandTag("CREATE TABLE"), nil
}

func (executor *fakeExecutor) Begin(context.Context) (pgx.Tx, error) { return executor, nil }
func (executor *fakeExecutor) Commit(context.Context) error          { executor.committed = true; return nil }
func (executor *fakeExecutor) Rollback(context.Context) error        { return nil }
