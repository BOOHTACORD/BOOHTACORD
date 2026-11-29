package uploadcommit_test

import (
	"context"
	"crypto/sha256"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"testing"
	"voice-platform/backend/internal/database/migrate"
	auth "voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
	dm "voice-platform/backend/internal/storage/finalize_staged_direct_message_attachment"
	dmpg "voice-platform/backend/internal/storage/finalize_staged_direct_message_attachment/postgres"
	text "voice-platform/backend/internal/storage/finalize_staged_text_attachment"
	textpg "voice-platform/backend/internal/storage/finalize_staged_text_attachment/postgres"
	fixture "voice-platform/backend/internal/testsupport/postgres"
)

type fixtureState struct {
	pool                       *pgxpool.Pool
	actor, peer, channel, pair string
	digest                     [sha256.Size]byte
}

func newFixture(t *testing.T) fixtureState {
	t.Helper()
	pool := fixture.New(t, t.Context(), "VOICE_PLATFORM_TEST_DATABASE_URL", fixture.LoopbackIP)
	if err := migrate.Run(t.Context(), pool); err != nil {
		t.Fatal("isolated migration failed")
	}
	f := fixtureState{pool: pool, actor: uuid.NewString(), peer: uuid.NewString(), channel: uuid.NewString(), pair: uuid.NewString(), digest: sha256.Sum256([]byte("synthetic-upload-session"))}
	f.exec(t, `INSERT INTO users(id,login,display_name,password_hash,role) VALUES($1,'first','First','test-only','MEMBER'),($2,'second','Second','test-only','MEMBER')`, f.actor, f.peer)
	category := uuid.NewString()
	f.exec(t, `INSERT INTO categories(id,name,position) VALUES($1,'Upload fixture',0)`, category)
	f.exec(t, `INSERT INTO channels(id,category_id,name,kind,position) VALUES($1,$2,'Upload fixture','TEXT',0)`, f.channel, category)
	f.exec(t, `INSERT INTO direct_messages(id,participant_one_id,participant_two_id) VALUES($1,LEAST($2::uuid,$3::uuid),GREATEST($2::uuid,$3::uuid))`, f.pair, f.actor, f.peer)
	f.exec(t, `INSERT INTO sessions(token_digest,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')`, f.digest[:], f.actor)
	return f
}
func (f fixtureState) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal("isolated fixture statement failed")
	}
}
func (f fixtureState) context(t *testing.T) context.Context {
	return sessionapi.WithPrincipal(t.Context(), auth.Principal{AccountID: f.actor, SessionDigest: f.digest})
}
func (f fixtureState) create(ctx context.Context, kind string) error {
	id, key := uuid.NewString(), uuid.NewString()
	if kind == "text" {
		_, err := textpg.New(textpg.NewPoolDatabase(f.pool)).Create(ctx, text.Request{ID: id, ActorID: f.actor, ChannelID: f.channel, OriginalName: "test.bin", StorageKey: key, SizeBytes: 1})
		return err
	}
	_, err := dmpg.New(dmpg.NewPoolDatabase(f.pool)).Create(ctx, dm.Request{ID: id, ActorID: f.actor, DirectMessageID: f.pair, OriginalName: "test.bin", StorageKey: key, SizeBytes: 1})
	return err
}
func (f fixtureState) count(t *testing.T) int {
	t.Helper()
	var n int
	if err := f.pool.QueryRow(t.Context(), "SELECT count(*) FROM attachments").Scan(&n); err != nil {
		t.Fatal("isolated count failed")
	}
	return n
}
