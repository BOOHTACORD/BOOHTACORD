package migrate

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
)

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
