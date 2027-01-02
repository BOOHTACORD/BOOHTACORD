package supportbridge

import (
	"context"
	"errors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"path/filepath"
	"testing"
)

func seedPublicFile(t *testing.T, db *pgxpool.Pool, actor, supportDM, messageID string) (string, []byte) {
	t.Helper()
	ctx := context.Background()
	root := t.TempDir()
	directory := filepath.Join(root, "unattached")
	if err := os.Mkdir(directory, 0700); err != nil {
		t.Fatal(err)
	}
	key, attachment := uuid.NewString(), uuid.NewString()
	fixture := []byte("Synthetic file fixture")
	if err := os.WriteFile(filepath.Join(directory, key), fixture, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO attachments(id,owner_id,direct_message_id,original_name,storage_key,byte_size,state,attached_at) VALUES($1,$2,$3,'synthetic.txt',$4,$5,'ATTACHED',now())`, attachment, actor, supportDM, key, len(fixture)); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO direct_message_attachments(message_id,attachment_id,position) VALUES($1,$2,0)`, messageID, attachment); err != nil {
		t.Fatal(err)
	}
	return root, fixture
}

func seedSupportPair(t *testing.T, db *pgxpool.Pool) (string, string, string, string, []byte) {
	t.Helper()
	ctx := context.Background()
	actor, other := uuid.NewString(), uuid.NewString()
	if _, err := db.Exec(ctx, `INSERT INTO users(id,login,display_name,password_hash,role) VALUES($1,'bridge-one','Synthetic','test-only','MEMBER'),($2,'bridge-two','Synthetic','test-only','MEMBER')`, actor, other); err != nil {
		t.Fatal(err)
	}
	var peer string
	if err := db.QueryRow(ctx, `SELECT account_id::text FROM support_product_identity`).Scan(&peer); err != nil {
		t.Fatal(err)
	}
	supportDM, ordinary := uuid.NewString(), uuid.NewString()
	for _, pair := range [][3]string{{supportDM, actor, peer}, {ordinary, actor, other}} {
		if _, err := db.Exec(ctx, `INSERT INTO direct_messages(id,participant_one_id,participant_two_id) VALUES($1,LEAST($2::uuid,$3::uuid),GREATEST($2::uuid,$3::uuid))`, pair[0], pair[1], pair[2]); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(ctx, `INSERT INTO support_public_consents(user_id,notice_version) VALUES($1,1)`, actor); err != nil {
		t.Fatal(err)
	}
	messageID := uuid.NewString()
	for index, dm := range []string{supportDM, ordinary} {
		id := messageID
		if index != 0 {
			id = uuid.NewString()
		}
		if _, err := db.Exec(ctx, `INSERT INTO direct_message_messages(id,direct_message_id,author_id,client_message_id,body) VALUES($1,$2,$3,$4,'Synthetic public test')`, id, dm, actor, uuid.NewString()); err != nil {
			t.Fatal(err)
		}
	}
	root, fixture := seedPublicFile(t, db, actor, supportDM, messageID)
	return actor, peer, supportDM, root, fixture
}

func checkLateRevocation(t *testing.T, w Worker, actor string, repair map[string]any) {
	t.Helper()
	ctx := context.Background()
	req := attachmentRepair{Operation: repair["operation_id"].(string), Conversation: repair["conversation"].(string), SHA256: repair["sha256"].(string)}
	read := false
	err := w.repairAttachment(ctx, req, func(item *file) ([]byte, error) {
		content, err := w.readFile(item)
		if err != nil {
			t.Fatal(err)
		}
		read = true
		if _, err := w.db.Exec(ctx, "DELETE FROM support_public_consents WHERE user_id=$1", actor); err != nil {
			t.Fatal(err)
		}
		return content, nil
	})
	if !read || !errors.Is(err, ErrGateway) {
		t.Fatal("consent revoked during read did not block repair")
	}
}
