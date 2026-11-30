package acquirevoiceleasepostgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	acquire "voice-platform/backend/internal/voice/acquire_voice_lease"
)

const selectIntent = `SELECT i.channel_id::text, COALESCE(i.lease_id::text,''), i.cancelled,
 COALESCE(l.revoked_at IS NOT NULL, true) FROM voice_recovery_intents i
 LEFT JOIN voice_leases l ON l.id=i.lease_id
 WHERE i.user_id=$1 AND i.session_token_digest=$2 AND i.intent_id=$3`
const insertIntent = `INSERT INTO voice_recovery_intents
 (user_id,session_token_digest,intent_id,channel_id,lease_id)
 VALUES ($1,$2,$3,$4,$5) RETURNING 1`

// The intent key is scoped to the authenticated account and session; it is not
// a lease identifier and cannot authorize access to another account's media.
func existingIntent(ctx context.Context, tx Transaction, request acquire.Request) (acquire.Result, bool, error) {
	if request.IntentID == "" {
		return acquire.Result{}, false, nil
	}
	if request.Transfer {
		return acquire.Result{}, true, acquire.ErrInvalidInput
	}
	var channel, lease string
	var cancelled, revoked bool
	err := tx.QueryRow(ctx, selectIntent, request.ActorID, request.SessionDigest[:], request.IntentID).Scan(&channel, &lease, &cancelled, &revoked)
	if errors.Is(err, pgx.ErrNoRows) {
		return acquire.Result{}, false, nil
	}
	if err != nil {
		return acquire.Result{}, true, fmt.Errorf("find recovery intent: %w", err)
	}
	if channel != request.ChannelID {
		return acquire.Result{}, true, acquire.ErrInvalidInput
	}
	if cancelled || revoked {
		return acquire.Result{}, true, acquire.ErrIntentCancelled
	}
	return acquire.Result{ID: lease, ChannelID: channel}, true, nil
}

func registerIntent(ctx context.Context, tx Transaction, request acquire.Request, lease string) error {
	if request.IntentID == "" {
		return nil
	}
	var inserted int
	if err := tx.QueryRow(ctx, insertIntent, request.ActorID, request.SessionDigest[:], request.IntentID, request.ChannelID, lease).Scan(&inserted); err != nil {
		return fmt.Errorf("record recovery intent: %w", err)
	}
	return nil
}
