package uploadcommit_test

import (
	"context"
	"testing"
	"time"
)

func TestCommitRechecksAuthorizationAfterRowLockWait(t *testing.T) {
	for _, kind := range []string{"text", "dm"} {
		for _, table := range []string{"users", "sessions"} {
			for _, invalidate := range []bool{false, true} {
				name := kind + "/" + table + "/valid"
				if invalidate {
					name = kind + "/" + table + "/revoked"
				}
				t.Run(name, func(t *testing.T) {
					f := newFixture(t)
					ctx, cancel := context.WithTimeout(f.context(t), 5*time.Second)
					defer cancel()
					transaction, err := f.pool.Begin(ctx)
					if err != nil {
						t.Fatal("fixture transaction failed")
					}
					defer transaction.Rollback(context.Background())
					if table == "users" {
						_, err = transaction.Exec(ctx, "SELECT id FROM users WHERE id=$1 FOR UPDATE", f.actor)
					} else {
						_, err = transaction.Exec(ctx, "SELECT user_id FROM sessions WHERE token_digest=$1 FOR UPDATE", f.digest[:])
					}
					if err != nil {
						t.Fatal("fixture row lock failed")
					}
					result := make(chan error, 1)
					go func() { result <- f.create(ctx, kind) }()
					application := f.pool.Config().ConnConfig.RuntimeParams["application_name"]
					waiting := false
					until := time.Now().Add(2 * time.Second)
					for time.Now().Before(until) {
						var count int
						err = f.pool.QueryRow(ctx, "SELECT count(*) FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'", application).Scan(&count)
						if err != nil {
							t.Fatal("lock observation failed")
						}
						if count > 0 {
							waiting = true
							break
						}
						select {
						case <-result:
							t.Fatal("metadata commit bypassed held authorization row")
						default:
						}
						time.Sleep(10 * time.Millisecond)
					}
					if !waiting {
						t.Fatal("real row-lock wait was not observed")
					}
					if invalidate {
						if table == "users" {
							_, err = transaction.Exec(ctx, "UPDATE users SET blocked_at=now() WHERE id=$1", f.actor)
						} else {
							_, err = transaction.Exec(ctx, "UPDATE sessions SET revoked_at=now() WHERE token_digest=$1", f.digest[:])
						}
						if err != nil {
							t.Fatal("fixture authorization change failed")
						}
					}
					if err = transaction.Commit(ctx); err != nil {
						t.Fatal("fixture commit failed")
					}
					select {
					case err = <-result:
						if invalidate {
							if err == nil || f.count(t) != 0 {
								t.Fatal("authorization change during row wait created metadata")
							}
						} else if err != nil || f.count(t) != 1 {
							t.Fatal("valid row-lock release did not recover")
						}
					case <-ctx.Done():
						t.Fatal("commit did not recover within its native deadline")
					}
				})
			}
		}
	}
}
