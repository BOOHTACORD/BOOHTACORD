package migrate

import (
	"strings"
	"testing"
)

func TestAFKMigrationAddsColumnsIdempotently(t *testing.T) {
	statement, err := files.ReadFile("migrations/0068_idle_presence_afk_voice.sql")
	if err != nil {
		t.Fatal("read AFK migration:", err)
	}
	for _, fragment := range []string{
		"ADD COLUMN IF NOT EXISTS afk_channel_id",
		"ADD COLUMN IF NOT EXISTS afk_timeout_seconds",
		"ADD COLUMN IF NOT EXISTS target_channel_id",
		"DROP CONSTRAINT IF EXISTS guild_settings_afk_enabled_pair_check",
		"DROP CONSTRAINT IF EXISTS voice_leases_revocation_reason_check",
	} {
		if !strings.Contains(string(statement), fragment) {
			t.Fatalf("AFK migration is not repeatable; missing %q", fragment)
		}
	}
}

func TestVoiceLeaseSessionDigestMigrationIsRepeatable(t *testing.T) {
	statement, err := files.ReadFile("migrations/0013_add_voice_lease_session_digest.sql")
	if err != nil {
		t.Fatalf("read migration: %v", err)
	}
	if !strings.Contains(string(statement), "ADD COLUMN IF NOT EXISTS session_token_digest") {
		t.Fatal("voice lease session digest migration must use ADD COLUMN IF NOT EXISTS")
	}
}
