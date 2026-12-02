package migrate

import "testing"

func TestReplayGuardPreservesUnknownMigrationBytes(t *testing.T) {
	for _, name := range []string{legacyRevocationMigration, "migrations/other.sql"} {
		statement := []byte("SELECT 'unknown migration';\n")
		if got := replaySafeStatement(name, statement); got != string(statement) {
			t.Fatalf("unknown migration %q was changed", name)
		}
	}
}
