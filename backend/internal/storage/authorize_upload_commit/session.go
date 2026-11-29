// Package uploadcommit binds attachment commits to the current authenticated session.
package uploadcommit

import (
	"context"
	"crypto/sha256"
	"time"
	authapi "voice-platform/backend/internal/identity/authenticate_session/api"
	"voice-platform/backend/internal/identity/session"
)

const IdleSeconds = int64(session.IdleLifetime / time.Second)

// Lock the account before its session, matching blocking/revocation lock order.
// Row-lock rechecks reject a revoke committed while this statement was waiting.
const SessionCTEs = `upload_actor AS MATERIALIZED (
 SELECT users.id FROM users
 WHERE users.id = $2 AND users.blocked_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM support_product_identity WHERE account_id=users.id)
 FOR SHARE OF users
), active_upload_session AS MATERIALIZED (
 SELECT sessions.user_id FROM upload_actor actor
 JOIN sessions ON sessions.user_id = actor.id
 WHERE sessions.token_digest = $7 AND sessions.revoked_at IS NULL
   AND sessions.expires_at > now()
   AND sessions.last_active_at > now() - ($8::double precision * interval '1 second')
 FOR SHARE OF sessions
)`

func Digest(ctx context.Context, actorID string) ([sha256.Size]byte, bool) {
	principal, ok := authapi.PrincipalFrom(ctx)
	return principal.SessionDigest, ok && actorID != "" && principal.AccountID == actorID && principal.SessionDigest != [sha256.Size]byte{}
}
