package acquirevoiceleasepostgres

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"sync"
	"testing"

	"github.com/google/uuid"
	acquirevoicelease "voice-platform/backend/internal/voice/acquire_voice_lease"
)

func TestConcurrentEntrantsAtNineteenSeatsAdmitOneAndConflictOne(t *testing.T) {
	pool := newVoiceFixture(t)
	ctx := context.Background()
	category, channel := uuid.NewString(), uuid.NewString()
	if _, err := pool.Exec(ctx, `INSERT INTO categories (id,name,position) VALUES ($1,'Capacity',0)`, category); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO channels (id,category_id,name,kind,position) VALUES ($1,$2,'Voice','VOICE',0)`, channel, category); err != nil {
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
	for index := 0; index < acquirevoicelease.VoiceRoomCapacity-1; index++ {
		user, session := account(fmt.Sprintf("cap%02d", index))
		if _, err := pool.Exec(ctx, `INSERT INTO voice_leases (id,user_id,channel_id,session_token_digest) VALUES ($1,$2,$3,$4)`, uuid.NewString(), user, channel, session[:]); err != nil {
			t.Fatal(err)
		}
	}
	firstUser, firstSession := account("capfirst")
	secondUser, secondSession := account("capsecond")
	repository := New(NewPoolDatabase(pool))
	var firstResult acquirevoicelease.Result
	var firstErr, secondErr error
	start := make(chan struct{})
	var group sync.WaitGroup
	group.Add(2)
	go func() {
		defer group.Done()
		<-start
		firstResult, firstErr = repository.Acquire(ctx, acquirevoicelease.Request{ID: uuid.NewString(), Input: acquirevoicelease.Input{ActorID: firstUser, ChannelID: channel, SessionDigest: firstSession}})
	}()
	go func() {
		defer group.Done()
		<-start
		_, secondErr = repository.Acquire(ctx, acquirevoicelease.Request{ID: uuid.NewString(), Input: acquirevoicelease.Input{ActorID: secondUser, ChannelID: channel, SessionDigest: secondSession}})
	}()
	close(start)
	group.Wait()
	firstRejected := errors.Is(firstErr, acquirevoicelease.ErrVoiceRoomFull)
	secondRejected := errors.Is(secondErr, acquirevoicelease.ErrVoiceRoomFull)
	if (firstErr != nil) != firstRejected || (secondErr != nil) != secondRejected || firstRejected == secondRejected {
		t.Fatalf("first = %v (%#v), second = %v", firstErr, firstResult, secondErr)
	}
	var active int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM voice_leases WHERE channel_id = $1 AND revoked_at IS NULL`, channel).Scan(&active); err != nil {
		t.Fatal(err)
	}
	if active != acquirevoicelease.VoiceRoomCapacity {
		t.Fatalf("active leases = %d", active)
	}
}
