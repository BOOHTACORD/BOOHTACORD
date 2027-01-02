package releasevoiceleasepostgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"voice-platform/backend/internal/database/migrate"
	auth "voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
	postgresfixture "voice-platform/backend/internal/testsupport/postgres"
	release "voice-platform/backend/internal/voice/release_voice_lease"
	releaseapi "voice-platform/backend/internal/voice/release_voice_lease/api"
)

func TestPostgresManualLeaveOnlyAttestsMatchingFreshRevocation(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool := postgresfixture.New(t, ctx, "VOICE_PLATFORM_TEST_DATABASE_URL", postgresfixture.LoopbackIP)
	if err := migrate.Run(ctx, pool); err != nil {
		t.Fatal(err)
	}
	user, category, channel := uuid.NewString(), uuid.NewString(), uuid.NewString()
	session := sha256.Sum256([]byte("synthetic-session"))
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("INSERT INTO users (id,login,display_name,password_hash,role) VALUES ($1,'qa_exit','Exit','test','MEMBER')", user)
	exec("INSERT INTO sessions (token_digest,user_id) VALUES ($1,$2)", session[:], user)
	exec("INSERT INTO categories (id,name,position) VALUES ($1,'Category',0)", category)
	exec("INSERT INTO channels (id,category_id,name,kind,position) VALUES ($1,$2,'Voice','VOICE',0)", channel, category)
	handler := releaseapi.NewHandler(release.New(New(NewPoolDatabase(pool))))
	const sid = "PA_Case-Sensitive_7"
	for _, manual := range []bool{false, true} {
		lease := uuid.NewString()
		exec("INSERT INTO voice_leases (id,user_id,channel_id,session_token_digest) VALUES ($1,$2,$3,$4)", lease, user, channel, session[:])
		send := func(actor string, digest [32]byte, participant string) {
			t.Helper()
			req := httptest.NewRequest(http.MethodDelete, "/", nil)
			req.SetPathValue("leaseID", lease)
			if participant != "" {
				req.Header.Set("X-Voice-Leave-Participant", participant)
			}
			req = req.WithContext(sessionapi.WithPrincipal(ctx, auth.Principal{AccountID: actor, SessionDigest: digest}))
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			if res.Code != 204 || res.Body.Len() != 0 {
				t.Fatalf("expected private empty 204, got %d", res.Code)
			}
		}
		send(uuid.NewString(), session, sid)
		send(user, sha256.Sum256([]byte("another-session")), sid)
		var count int
		if err := pool.QueryRow(ctx, "SELECT count(*) FROM audit_events WHERE event_type='VOICE_LEASE_RELEASED' AND metadata->>'lease_id'=$1", lease).Scan(&count); err != nil || count != 0 {
			t.Fatalf("unowned release recorded: count=%d err=%v", count, err)
		}
		participant, want := "", ""
		if manual {
			participant = sid
			hash := sha256.Sum256([]byte("v1:" + lease + ":" + channel + ":" + sid))
			want = hex.EncodeToString(hash[:])
		}
		send(user, session, participant)
		send(user, session, "PA_other")
		var valid bool
		err := pool.QueryRow(ctx, `SELECT count(*),bool_and(
            metadata = jsonb_build_object('lease_id',$1::text,'channel_id',$2::text)
            || CASE WHEN $3::text='' THEN '{}'::jsonb ELSE jsonb_build_object('leave_proof',$3::text) END)
            FROM audit_events WHERE event_type='VOICE_LEASE_RELEASED' AND metadata->>'lease_id'=$1`,
			lease, channel, want).Scan(&count, &valid)
		if err != nil || count != 1 || !valid {
			t.Fatalf("release audit mismatch: manual=%t count=%d err=%v", manual, count, err)
		}
	}
}
