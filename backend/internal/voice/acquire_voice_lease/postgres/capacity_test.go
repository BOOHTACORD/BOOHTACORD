package acquirevoiceleasepostgres

import (
	"context"
	"crypto/sha256"
	"errors"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	acquirevoicelease "voice-platform/backend/internal/voice/acquire_voice_lease"
)

func TestAcquireRejectsFullRoomWithoutActiveLease(t *testing.T) {
	digest := sha256.Sum256([]byte("session"))
	transaction := &fakeTransaction{rows: []fakeRow{{values: []any{[]byte("session")}}, {values: []any{"voice-1"}}, {err: pgx.ErrNoRows}, {values: []any{int64(acquirevoicelease.VoiceRoomCapacity)}}}}
	_, err := New(&fakeDatabase{transaction: transaction}).Acquire(context.Background(), acquirevoicelease.Request{ID: "lease-1", Input: acquirevoicelease.Input{ActorID: "user-1", ChannelID: "voice-1", SessionDigest: digest}})
	if !errors.Is(err, acquirevoicelease.ErrVoiceRoomFull) || transaction.committed {
		t.Fatalf("error = %v, committed = %v", err, transaction.committed)
	}
}

func TestTransferIntoFullRoomKeepsPriorLease(t *testing.T) {
	digest := sha256.Sum256([]byte("session"))
	transaction := &fakeTransaction{rows: []fakeRow{{values: []any{[]byte("session")}}, {values: []any{"voice-new"}}, {values: []any{"lease-old", "voice-old"}}, {values: []any{int64(acquirevoicelease.VoiceRoomCapacity)}}}}
	_, err := New(&fakeDatabase{transaction: transaction}).Acquire(context.Background(), acquirevoicelease.Request{ID: "lease-new", Input: acquirevoicelease.Input{ActorID: "user-1", ChannelID: "voice-new", SessionDigest: digest, Transfer: true}})
	if !errors.Is(err, acquirevoicelease.ErrVoiceRoomFull) || transaction.committed || !transaction.rolledBack {
		t.Fatalf("error = %v, committed = %v, rolledBack = %v", err, transaction.committed, transaction.rolledBack)
	}
	for _, statement := range transaction.statements {
		if strings.Contains(statement, "revocation_reason = 'TRANSFER'") || strings.Contains(statement, "INSERT INTO voice_leases") {
			t.Fatalf("mutating statement before capacity rejection: %q", statement)
		}
	}
}
