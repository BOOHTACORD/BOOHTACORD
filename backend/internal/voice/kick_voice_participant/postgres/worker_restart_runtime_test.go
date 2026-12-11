//go:build tracing_runtime

package kickvoiceparticipantpostgres

import (
	"os"
	"testing"
	"time"

	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	worker "voice-platform/backend/internal/media/dispatch_voice_sfu_revocation"
	fixture "voice-platform/backend/internal/testsupport/guild_lifecycle"
	kick "voice-platform/backend/internal/voice/kick_voice_participant"
)

func TestWorkerProcessRestart(t *testing.T) {
	if os.Getenv("TRACE_QA_DISPATCH_CHILD") == "1" {
		dispatchChild(t)
		return
	}
	privateRuntimeURL(t, "TRACE_QA_SFU_URL")
	privateRuntimeURL(t, "TRACE_QA_TEMPO_URL")
	f := fixture.New(t)
	account, lease := seedTraceLease(t, f)
	schema := f.Pool.Config().ConnConfig.RuntimeParams["search_path"]
	provider := sdktrace.NewTracerProvider(runtimeExporter(t))
	defer provider.Shutdown(t.Context())
	ctx, parent := provider.Tracer("synthetic-qa").Start(f.Context, "admin.revoke")
	result, err := New(NewPoolDatabase(f.Pool)).Kick(ctx, kick.Input{ActorID: f.Admin, TargetID: account})
	parent.End()
	if err != nil || result.RevokedLeases != 1 {
		t.Fatal("kick did not revoke one lease", err)
	}
	sc := parent.SpanContext()
	cause := workerGraphWant{Trace: sc.TraceID().String(), Span: sc.SpanID().String(), Name: "admin.revoke"}
	first := dispatchInNewProcess(t, f.Context, schema, true)
	var pending bool
	err = f.Pool.QueryRow(f.Context, `SELECT attempt_count=1 AND completed_at IS NULL AND claim_token IS NULL
 AND last_error_code='SFU_UNAVAILABLE' AND next_attempt_at>now() FROM voice_sfu_revocations WHERE lease_id=$1`, lease).Scan(&pending)
	if err != nil || !pending {
		t.Fatal("missing durable retry after child exit", err)
	}
	store := worker.NewRepository(worker.NewPoolDatabase(f.Pool))
	if rows, err := store.Claim(f.Context, 1); err != nil || len(rows) != 0 {
		t.Fatal("retry claimed before backoff elapsed", err)
	}
	for {
		var due bool
		if err := f.Pool.QueryRow(f.Context, `SELECT next_attempt_at<=now() FROM voice_sfu_revocations WHERE lease_id=$1`, lease).Scan(&due); err != nil {
			t.Fatal(err)
		}
		if due {
			break
		}
		time.Sleep(200 * time.Millisecond)
	}
	second := dispatchInNewProcess(t, f.Context, schema, false)
	var done bool
	err = f.Pool.QueryRow(f.Context, `SELECT attempt_count=2 AND completed_at IS NOT NULL AND claim_token IS NULL
 AND last_error_code IS NULL FROM voice_sfu_revocations WHERE lease_id=$1`, lease).Scan(&done)
	if err != nil || !done {
		t.Fatal("revocation not confirmed after restart", err)
	}
	if rows, err := store.Claim(f.Context, 1); err != nil || len(rows) != 0 {
		t.Fatal("completed item redelivered", err)
	}
	verifyWorkerAttempts(t, cause, first, second)
}
