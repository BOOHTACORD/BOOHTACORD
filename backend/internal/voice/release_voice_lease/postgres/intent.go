package releasevoiceleasepostgres

// Cancellation is durable and scoped to the authenticated account/session.
// The shared account lock serializes it with a delayed acquisition.
const cancelIntent = `INSERT INTO voice_recovery_intents
 (user_id,session_token_digest,intent_id,channel_id,cancelled)
 SELECT $2,$3,$1,$4,true
 WHERE EXISTS (SELECT 1 FROM channels WHERE id=$4 AND kind='VOICE')
   AND EXISTS (SELECT 1 FROM sessions WHERE token_digest=$3 AND user_id=$2 AND revoked_at IS NULL)
 ON CONFLICT (user_id,session_token_digest,intent_id) DO UPDATE SET cancelled=true
 WHERE voice_recovery_intents.channel_id=EXCLUDED.channel_id
 RETURNING COALESCE(lease_id::text,'')`
