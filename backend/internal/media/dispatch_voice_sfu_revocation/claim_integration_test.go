package dispatchvoicesfurevocation

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/codes"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"voice-platform/backend/internal/database/migrate"
	postgresfixture "voice-platform/backend/internal/testsupport/postgres"
)

func TestReclaimedWorkCannotBeCompletedByPreviousOwner(t *testing.T) {
	ctx := context.Background()
	db := postgresfixture.New(t, ctx, "TEST_DATABASE_URL", postgresfixture.LoopbackIP)
	if err := migrate.Run(ctx, db); err != nil {
		t.Fatal(err)
	}
	actor, category, channel, lease := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	for _, seed := range []struct {
		sql  string
		args []any
	}{
		{"INSERT INTO users (id,login,display_name,password_hash,role) VALUES ($1,'worker','Synthetic','test','MEMBER')", []any{actor}},
		{"INSERT INTO sessions(token_digest,user_id) VALUES ($1,$2)", []any{make([]byte, 32), actor}},
		{"INSERT INTO categories(id,name,position) VALUES($1,'Synthetic',0)", []any{category}},
		{"INSERT INTO channels(id,category_id,name,kind,position) VALUES($1,$2,'Synthetic','VOICE',0)", []any{channel, category}},
		{"INSERT INTO voice_leases(id,user_id,channel_id,session_token_digest,revoked_at,revocation_reason) VALUES($1,$2,$3,$4,now(),'KICK')", []any{lease, actor, channel, make([]byte, 32)}},
		{"INSERT INTO voice_sfu_revocations(lease_id,channel_id) VALUES($1,$2)", []any{lease, channel}},
	} {
		if _, err := db.Exec(ctx, seed.sql, seed.args...); err != nil {
			t.Fatal(err)
		}
	}
	recorder := tracetest.NewSpanRecorder()
	provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
	original := otel.GetTracerProvider()
	otel.SetTracerProvider(provider)
	defer otel.SetTracerProvider(original)
	defer provider.Shutdown(ctx)
	repo := NewRepository(NewPoolDatabase(db))
	var owner Item
	snapshot := func() string {
		var value string
		err := db.QueryRow(ctx, "SELECT row(v.*)::text FROM voice_sfu_revocations v WHERE lease_id=$1", lease).Scan(&value)
		if err != nil {
			t.Fatal(err)
		}
		return value
	}
	for _, removeErr := range []error{errors.New("unavailable"), nil} {
		var before string
		result, err := New(repo, removerFunc(func(context.Context, string, string) error {
			if _, err := db.Exec(ctx, "UPDATE voice_sfu_revocations SET claimed_at=now()-interval '31 seconds'"); err != nil {
				t.Fatal(err)
			}
			reclaimed, err := repo.Claim(ctx, 1)
			if err != nil || len(reclaimed) != 1 {
				t.Fatal("missing second claim", err)
			}
			owner = reclaimed[0]
			before = snapshot()
			return removeErr
		})).Dispatch(ctx, 1)
		if !errors.Is(err, ErrStaleClaim) || errors.Is(err, ErrPending) || result.Confirmed != 0 || result.Pending != 0 || snapshot() != before {
			t.Errorf("stale claim reported success or changed current owner: %+v", result)
		}
		spans := recorder.Ended()
		span := spans[len(spans)-1]
		if span.Status().Code != codes.Error || span.Status().Description != "stale_claim" {
			t.Error("wrong stale trace outcome")
		}
		if removeErr != nil {
			if err := repo.Retry(ctx, owner, "SFU_UNAVAILABLE"); err != nil {
				t.Fatal(err)
			}
			if _, err := db.Exec(ctx, "UPDATE voice_sfu_revocations SET next_attempt_at=now()"); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := repo.Confirm(ctx, owner); err != nil {
		t.Fatal(err)
	}
	if err := repo.Confirm(ctx, owner); !errors.Is(err, ErrStaleClaim) {
		t.Fatal("duplicate completion accepted")
	}
	expired, cancel := context.WithCancel(ctx)
	cancel()
	if err := repo.Retry(expired, owner, "SFU_UNAVAILABLE"); !errors.Is(err, context.Canceled) {
		t.Fatal("database failure hidden")
	}
}
