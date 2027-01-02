package supportbridge

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"voice-platform/backend/internal/database/migrate"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
	postgresfixture "voice-platform/backend/internal/testsupport/postgres"
)

func TestWorkerOnlyExportsNewConsentedSupportAndImportsReplyExactlyOnce(t *testing.T) {
	ctx := context.Background()
	db := postgresfixture.New(t, ctx, "TEST_DATABASE_URL", postgresfixture.LoopbackIP)
	if err := migrate.Run(ctx, db); err != nil {
		t.Fatal(err)
	}
	actor, peer, supportDM, root, fixture := seedSupportPair(t, db)
	exports := 0
	uploaded := false
	puts := 0
	var repair map[string]any
	conversation := ""
	invalid := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method == "PUT" && strings.HasPrefix(r.URL.Path, "/support/v1/blobs/") {
			body, _ := io.ReadAll(r.Body)
			puts++
			uploaded = string(body) == string(fixture)
			w.WriteHeader(200)
			return
		}
		switch r.URL.Path {
		case "/support/v1/status":
			json.NewEncoder(w).Encode(map[string]any{"notice_version": 1, "public": true, "repository": "BOOHTACORD/BOOHTACORD"})
		case "/support/v1/messages":
			var payload struct {
				publication
				UserID string `json:"user_id"`
			}
			if json.NewDecoder(r.Body).Decode(&payload) != nil {
				invalid = true
			}
			exports++
			conversation = payload.Conversation
			if payload.UserID != actor || payload.Body != "Synthetic public test" || payload.Consent != 1 || conversation == supportDM || payload.Operation == "" || len(payload.Files) != 1 {
				invalid = true
			}
			if len(payload.Files) == 1 {
				repair = map[string]any{"operation_id": payload.Operation, "conversation": conversation, "index": 0, "sha256": payload.Files[0].SHA256}
			}
			w.WriteHeader(202)
		case "/support/v1/replies":
			if r.URL.Query().Get("after") == "0" {
				json.NewEncoder(w).Encode(map[string]any{"replies": []any{map[string]any{"id": 101, "conversation": conversation, "body": "Synthetic operator reply"}}})
			} else {
				json.NewEncoder(w).Encode(map[string]any{"replies": []any{}, "repair": repair})
			}
		default:
			invalid = true
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	worker, err := NewWorker(ctx, db, root, server.URL+"/support/v1", eventhub.New(64))
	if err != nil {
		t.Fatal(err)
	}
	if err = worker.Tick(ctx); err != nil {
		t.Fatal("first bridge tick failed", err)
	}
	if err = worker.Tick(ctx); err != nil {
		t.Fatal("replayed bridge tick failed", err)
	}
	if puts != 2 {
		t.Fatalf("expected initial upload and one repair, got %d", puts)
	}
	original := repair["sha256"]
	repair["sha256"] = strings.Repeat("0", 64)
	if !errors.Is(worker.Tick(ctx), ErrGateway) || puts != 2 {
		t.Fatal("mismatched digest did not fail safely")
	}
	repair["sha256"] = original
	checkLateRevocation(t, worker, actor, repair)
	if !errors.Is(worker.Tick(ctx), ErrGateway) || puts != 2 {
		t.Fatal("retried attachment without consent")
	}
	var replies, pending int
	if err = db.QueryRow(ctx, `SELECT count(*) FROM direct_message_messages WHERE author_id=$1 AND direct_message_id=$2`, peer, supportDM).Scan(&replies); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(ctx, `SELECT count(*) FROM support_public_outbox WHERE delivered_at IS NULL`).Scan(&pending); err != nil {
		t.Fatal(err)
	}
	if invalid || !uploaded || exports != 1 || replies != 1 || pending != 0 {
		t.Fatalf("unsafe bridge result exports=%d replies=%d pending=%d", exports, replies, pending)
	}
}
