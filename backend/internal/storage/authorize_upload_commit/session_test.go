package uploadcommit_test

import (
	"testing"
	auth "voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
)

func TestCommitRequiresCurrentExactSession(t *testing.T) {
	for _, kind := range []string{"text", "dm"} {
		for _, state := range []string{"active", "revoked", "expired", "idle", "deleted", "wrong_owner", "missing_principal", "zero_digest", "actor_mismatch", "blocked_actor", "unrelated_session_revoked"} {
			t.Run(kind+"/"+state, func(t *testing.T) {
				f := newFixture(t)
				ctx := f.context(t)
				switch state {
				case "revoked":
					f.exec(t, "UPDATE sessions SET revoked_at=now() WHERE token_digest=$1", f.digest[:])
				case "expired":
					f.exec(t, "UPDATE sessions SET expires_at=now()-interval '1 second' WHERE token_digest=$1", f.digest[:])
				case "idle":
					f.exec(t, "UPDATE sessions SET last_active_at=now()-interval '31 days' WHERE token_digest=$1", f.digest[:])
				case "deleted":
					f.exec(t, "DELETE FROM sessions WHERE token_digest=$1", f.digest[:])
				case "wrong_owner":
					f.exec(t, "UPDATE sessions SET user_id=$1 WHERE token_digest=$2", f.peer, f.digest[:])
				case "missing_principal":
					ctx = t.Context()
				case "zero_digest":
					ctx = sessionapi.WithPrincipal(t.Context(), auth.Principal{AccountID: f.actor})
				case "actor_mismatch":
					ctx = sessionapi.WithPrincipal(t.Context(), auth.Principal{AccountID: f.peer, SessionDigest: f.digest, Role: "ADMINISTRATOR"})
				case "blocked_actor":
					f.exec(t, "UPDATE users SET blocked_at=now() WHERE id=$1", f.actor)
				case "unrelated_session_revoked":
					f.exec(t, "INSERT INTO sessions(token_digest,user_id,expires_at,revoked_at) VALUES($1,$2,now()+interval '1 hour',now())", make([]byte, 32), f.actor)
				}
				err := f.create(ctx, kind)
				if state == "active" || state == "unrelated_session_revoked" {
					if err != nil || f.count(t) != 1 {
						t.Fatal("valid independent session failed to commit")
					}
				} else if err == nil || f.count(t) != 0 {
					t.Fatal("unavailable or mismatched session committed attachment metadata")
				}
			})
		}
	}
}
