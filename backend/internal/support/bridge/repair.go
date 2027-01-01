package supportbridge

import (
	"context"
	"strconv"
	"time"
)

type attachmentRepair struct {
	Operation    string `json:"operation_id"`
	Conversation string `json:"conversation"`
	Index        int    `json:"index"`
	SHA256       string `json:"sha256"`
}

// Only repair an already accepted attachment. The gateway cannot select an
// arbitrary storage key, request a DM export, or bypass a later consent change.
func (w Worker) repairAttachment(parent context.Context, req attachmentRepair, read func(*file) ([]byte, error)) error {
	if len(req.Operation) != 32 || len(req.Conversation) != 32 || len(req.SHA256) != 64 || req.Index < 0 || req.Index >= 10 {
		return ErrGateway
	}
	ctx, cancel := context.WithTimeout(parent, 30*time.Second)
	defer cancel()
	rows, err := w.db.Query(ctx, repairQuery, req.Conversation, req.Index, nil)
	if err != nil {
		return ErrGateway
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var item file
		if rows.Scan(&id, &item.key, &item.Size) != nil {
			return ErrGateway
		}
		if w.client.opaque("message", id) != req.Operation {
			continue
		}
		rows.Close()
		body, err := read(&item)
		if err != nil || item.SHA256 != req.SHA256 {
			return ErrGateway
		}
		// Recheck consent, membership, cancellation and the original attachment
		// after potentially slow disk I/O. Never hold a row lock over HTTP.
		var currentID, key string
		var size int64
		err = w.db.QueryRow(ctx, repairQuery, req.Conversation, req.Index, id).Scan(&currentID, &key, &size)
		if err != nil || currentID != id || key != item.key || size != item.Size {
			return ErrGateway
		}
		return w.client.request(ctx, "PUT", "/blobs/"+req.Operation+"/"+strconv.Itoa(req.Index), body, nil)
	}
	return ErrGateway
}

const repairQuery = `SELECT o.id::text, a.storage_key::text, a.byte_size
        FROM support_public_routes r
        JOIN direct_messages dm ON dm.id=r.direct_message_id
        JOIN support_product_identity p ON p.singleton AND p.account_id IN (dm.participant_one_id,dm.participant_two_id)
        JOIN support_contact_configuration c ON c.mode='product' AND c.support_account_id=p.account_id
        JOIN direct_message_messages m ON m.direct_message_id=dm.id
        JOIN support_public_outbox o ON o.message_id=m.id AND o.notice_version=p.notice_version
        JOIN support_public_consents consent ON consent.user_id=m.author_id AND consent.notice_version=o.notice_version
        JOIN users u ON u.id=m.author_id AND u.blocked_at IS NULL
        JOIN direct_message_attachments link ON link.message_id=m.id AND link.position=$2
        JOIN attachments a ON a.id=link.attachment_id AND a.direct_message_id=dm.id AND a.owner_id=m.author_id
        WHERE r.conversation=$1 AND o.delivered_at IS NOT NULL AND o.cancelled_at IS NULL
        AND m.deleted_at IS NULL AND a.state='ATTACHED' AND ($3::uuid IS NULL OR o.id=$3)`
