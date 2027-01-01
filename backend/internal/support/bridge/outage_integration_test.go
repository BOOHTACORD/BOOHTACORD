package supportbridge

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/google/uuid"
	"voice-platform/backend/internal/database/migrate"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
	postgresfixture "voice-platform/backend/internal/testsupport/postgres"
)

func TestUnreadableFileDoesNotBlockAnotherConversation(t *testing.T) {
	ctx := context.Background()
	db := postgresfixture.New(t, ctx, "TEST_DATABASE_URL", postgresfixture.LoopbackIP)
	if err := migrate.Run(ctx, db); err != nil {
		t.Fatal(err)
	}
	var peer string
	if err := db.QueryRow(ctx, "SELECT account_id::text FROM support_product_identity").Scan(&peer); err != nil {
		t.Fatal(err)
	}
	broken, healthy := uuid.NewString(), uuid.NewString()
	for _, dm := range []string{broken, healthy} {
		actor, message := uuid.NewString(), uuid.NewString()
		if _, err := db.Exec(ctx, "INSERT INTO users(id,login,display_name,password_hash,role) VALUES($1,$2,'Synthetic','test-only','MEMBER')", actor, "test-"+actor[:8]); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(ctx, "INSERT INTO direct_messages(id,participant_one_id,participant_two_id) VALUES($1,LEAST($2::uuid,$3::uuid),GREATEST($2::uuid,$3::uuid))", dm, actor, peer); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(ctx, "INSERT INTO support_public_consents(user_id,notice_version) VALUES($1,1)", actor); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(ctx, "INSERT INTO direct_message_messages(id,direct_message_id,author_id,client_message_id,body) VALUES($1,$2,$3,$4,'Synthetic')", message, dm, actor, uuid.NewString()); err != nil {
			t.Fatal(err)
		}
		if dm == broken {
			seedPublicFile(t, db, actor, dm, message) // Deliberately separate storage root.
			if _, err := db.Exec(ctx, "INSERT INTO direct_message_messages(id,direct_message_id,author_id,client_message_id,body) VALUES($1,$2,$3,$4,'Later')", uuid.NewString(), dm, actor, uuid.NewString()); err != nil {
				t.Fatal(err)
			}
		}
	}
	var exported []string
	var route string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/support/v1/status":
			json.NewEncoder(w).Encode(map[string]any{"notice_version": 1, "public": true, "repository": "BOOHTACORD/BOOHTACORD"})
		case "/support/v1/messages":
			var msg publication
			json.NewDecoder(r.Body).Decode(&msg)
			exported = append(exported, msg.Conversation)
			w.WriteHeader(http.StatusAccepted)
		case "/support/v1/replies":
			if len(exported) > 0 && r.URL.Query().Get("after") == "0" {
				json.NewEncoder(w).Encode(map[string]any{"replies": []any{map[string]any{"id": 1, "conversation": route, "body": "Synthetic reply"}}})
				return
			}
			w.Write([]byte(`{"replies":[]}`))
		default:
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, "unattached"), 0700); err != nil {
		t.Fatal(err)
	}
	worker, err := NewWorker(ctx, db, root, server.URL+"/support/v1", eventhub.New(64))
	if err != nil {
		t.Fatal(err)
	}
	route = worker.client.opaque("conversation", healthy)
	if err := worker.Tick(ctx); !errors.Is(err, ErrGateway) {
		t.Fatal("expected read failure")
	}
	var replies int
	if err := db.QueryRow(ctx, "SELECT count(*) FROM direct_message_messages WHERE author_id=$1 AND direct_message_id=$2", peer, healthy).Scan(&replies); err != nil {
		t.Fatal(err)
	}
	if len(exported) != 1 || exported[0] != route || replies != 1 {
		t.Fatalf("exports=%d replies=%d", len(exported), replies)
	}
}

func TestSlowPublicationLeavesTimeForReplies(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	publication, stop := publicationContext(ctx)
	defer stop()
	end, _ := ctx.Deadline()
	cutoff, ok := publication.Deadline()
	if !ok || end.Sub(cutoff) < 200*time.Millisecond || publication.Err() != nil {
		t.Fatal("no reply budget")
	}
	cancel()
	if publication.Err() != context.Canceled {
		t.Fatal("detached publication")
	}
}
