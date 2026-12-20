package acquirevoiceleasepostgres

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"testing"

	"github.com/google/uuid"
	acquirevoicelease "voice-platform/backend/internal/voice/acquire_voice_lease"
)

func TestTransferToFullRoomRejectedThenSucceedsAfterSeatFrees(t *testing.T) {
	pool := newVoiceFixture(t)
	ctx := context.Background()
	category, sourceChannel, destinationChannel := uuid.NewString(), uuid.NewString(), uuid.NewString()
	if _, err := pool.Exec(ctx, `INSERT INTO categories (id,name,position) VALUES ($1,'Transfer',0)`, category); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO channels (id,category_id,name,kind,position) VALUES ($1,$2,'Source','VOICE',0)`, sourceChannel, category); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO channels (id,category_id,name,kind,position) VALUES ($1,$2,'Destination','VOICE',1)`, destinationChannel, category); err != nil {
		t.Fatal(err)
	}
	account := func(login string) (string, [sha256.Size]byte) {
		user, session := uuid.NewString(), sha256.Sum256([]byte(login))
		if _, err := pool.Exec(ctx, `INSERT INTO users (id,login,display_name,password_hash,role) VALUES ($1,$2,'QA','test','MEMBER')`, user, login); err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, `INSERT INTO sessions (token_digest,user_id) VALUES ($1,$2)`, session[:], user); err != nil {
			t.Fatal(err)
		}
		return user, session
	}
	actor, actorSession := account("transferactor")
	sourceLeaseID := uuid.NewString()
	if _, err := pool.Exec(ctx, `INSERT INTO voice_leases (id,user_id,channel_id,session_token_digest) VALUES ($1,$2,$3,$4)`, sourceLeaseID, actor, sourceChannel, actorSession[:]); err != nil {
		t.Fatal(err)
	}
	for index := 0; index < acquirevoicelease.VoiceRoomCapacity; index++ {
		user, session := account(fmt.Sprintf("seat%02d", index))
		if _, err := pool.Exec(ctx, `INSERT INTO voice_leases (id,user_id,channel_id,session_token_digest) VALUES ($1,$2,$3,$4)`, uuid.NewString(), user, destinationChannel, session[:]); err != nil {
			t.Fatal(err)
		}
	}
	repository := New(NewPoolDatabase(pool))
	_, firstErr := repository.Acquire(ctx, acquirevoicelease.Request{ID: uuid.NewString(), Input: acquirevoicelease.Input{ActorID: actor, ChannelID: destinationChannel, SessionDigest: actorSession, Transfer: true}})
	if !errors.Is(firstErr, acquirevoicelease.ErrVoiceRoomFull) {
		t.Fatalf("full-room transfer error = %v", firstErr)
	}
	var sourceActive, destinationActive, actorDestinationActive int
	if err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM voice_leases WHERE id = $1 AND revoked_at IS NULL),
		(SELECT count(*) FROM voice_leases WHERE channel_id = $2 AND revoked_at IS NULL),
		(SELECT count(*) FROM voice_leases WHERE channel_id = $2 AND user_id = $3 AND revoked_at IS NULL)`,
		sourceLeaseID, destinationChannel, actor).Scan(&sourceActive, &destinationActive, &actorDestinationActive); err != nil {
		t.Fatal(err)
	}
	if sourceActive != 1 || destinationActive != acquirevoicelease.VoiceRoomCapacity || actorDestinationActive != 0 {
		t.Fatalf("after rejection: source = %d, destination = %d, actor destination = %d", sourceActive, destinationActive, actorDestinationActive)
	}
	freed, err := pool.Exec(ctx, `UPDATE voice_leases SET revoked_at = now(), revocation_reason = 'VOLUNTARY_LEAVE'
		WHERE id = (SELECT id FROM voice_leases WHERE channel_id = $1 AND revoked_at IS NULL ORDER BY id LIMIT 1)`, destinationChannel)
	if err != nil {
		t.Fatal(err)
	}
	if freed.RowsAffected() != 1 {
		t.Fatalf("freed destination seats = %d", freed.RowsAffected())
	}
	result, retryErr := repository.Acquire(ctx, acquirevoicelease.Request{ID: uuid.NewString(), Input: acquirevoicelease.Input{ActorID: actor, ChannelID: destinationChannel, SessionDigest: actorSession, Transfer: true}})
	if retryErr != nil {
		t.Fatalf("retry transfer error = %v", retryErr)
	}
	if result.ChannelID != destinationChannel || !result.Transferred {
		t.Fatalf("retry result = %#v", result)
	}
	var destinationAfter, actorDestinationAfter, actorActiveAfter, sourceRevoked int
	if err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM voice_leases WHERE channel_id = $1 AND revoked_at IS NULL),
		(SELECT count(*) FROM voice_leases WHERE channel_id = $1 AND user_id = $2 AND revoked_at IS NULL),
		(SELECT count(*) FROM voice_leases WHERE user_id = $2 AND revoked_at IS NULL),
		(SELECT count(*) FROM voice_leases WHERE id = $3 AND revoked_at IS NOT NULL AND revocation_reason = 'TRANSFER')`,
		destinationChannel, actor, sourceLeaseID).Scan(&destinationAfter, &actorDestinationAfter, &actorActiveAfter, &sourceRevoked); err != nil {
		t.Fatal(err)
	}
	if destinationAfter != acquirevoicelease.VoiceRoomCapacity || actorDestinationAfter != 1 || actorActiveAfter != 1 || sourceRevoked != 1 {
		t.Fatalf("after retry: destination = %d, actor destination = %d, actor active = %d, source revoked = %d", destinationAfter, actorDestinationAfter, actorActiveAfter, sourceRevoked)
	}
}
