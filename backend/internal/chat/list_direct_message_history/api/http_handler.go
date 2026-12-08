package listdirectmessagehistoryapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	listdirectmessagehistory "voice-platform/backend/internal/chat/list_direct_message_history"
	"voice-platform/backend/internal/chat/list_direct_message_history/transport"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
	"voice-platform/backend/internal/security/request_id"
)

type Lister interface {
	List(context.Context, listdirectmessagehistory.Input) (listdirectmessagehistory.Result, error)
}

func NewHandler(lister Lister) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		principal, ok := sessionapi.PrincipalFrom(request.Context())
		if !ok {
			writeError(writer, request, http.StatusInternalServerError, "INTERNAL", "Не удалось загрузить личные сообщения")
			return
		}
		limit := 50
		if value := request.URL.Query().Get("limit"); value != "" {
			parsed, err := strconv.Atoi(value)
			if err != nil {
				writeError(writer, request, http.StatusBadRequest, "VALIDATION_FAILED", "Некорректная страница личных сообщений")
				return
			}
			limit = parsed
		}
		result, err := lister.List(request.Context(), listdirectmessagehistory.Input{ActorID: principal.AccountID, DirectMessageID: request.PathValue("directMessageID"), Before: request.URL.Query().Get("before"), At: request.URL.Query().Get("at"), After: request.URL.Query().Get("after"), Limit: limit})
		if errors.Is(err, listdirectmessagehistory.ErrInvalidInput) {
			writeError(writer, request, http.StatusBadRequest, "VALIDATION_FAILED", "Некорректная страница личных сообщений")
			return
		}
		if errors.Is(err, listdirectmessagehistory.ErrDirectMessageUnavailable) {
			writeError(writer, request, http.StatusNotFound, "NOT_FOUND", "Личный диалог недоступен")
			return
		}
		if err != nil {
			writeError(writer, request, http.StatusInternalServerError, "INTERNAL", "Не удалось загрузить личные сообщения")
			return
		}
		writer.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(writer).Encode(transportPage(result))
	})
}

// transportPage maps the domain result onto the generated contract DTOs. The
// generated ToMap emits nil slices as null, so the corpus normalization rules
// (empty arrays for deleted or missing attachments/mentions/messages, omitted
// empty cursor, reply target and edit instant) are applied here explicitly.
func transportPage(result listdirectmessagehistory.Result) transport.DirectMessageMessagePage {
	messages := make([]transport.DirectMessageMessageHistoryItem, 0, len(result.Messages))
	for _, value := range result.Messages {
		messages = append(messages, transportItem(value))
	}
	page := transport.DirectMessageMessagePage{Messages: messages}
	if result.NextCursor != "" {
		cursor := result.NextCursor
		page.NextCursor = &cursor
	}
	return page
}

func transportItem(value listdirectmessagehistory.Message) transport.DirectMessageMessageHistoryItem {
	item := transport.DirectMessageMessageHistoryItem{
		Id:              value.ID,
		DirectMessageId: value.DirectMessageID,
		AuthorId:        value.AuthorID,
		ClientMessageId: value.ClientMessageID,
		Body:            value.Body,
		CreatedAt:       value.CreatedAt,
		EditedAt:        value.EditedAt,
		Revision:        int64(value.Revision),
		Deleted:         value.Deleted,
		Attachments:     []transport.TextMessageAttachment{},
		MentionUserIds:  []string{},
	}
	if value.ReplyToID != "" {
		replyToID := value.ReplyToID
		item.ReplyToId = &replyToID
	}
	if value.ReplyPreview != nil {
		item.ReplyPreview = &transport.DirectMessageReplyPreview{Id: value.ReplyPreview.ID, AuthorId: value.ReplyPreview.AuthorID, Body: value.ReplyPreview.Body, Deleted: value.ReplyPreview.Deleted}
	}
	if !value.Deleted {
		for _, attachment := range value.Attachments {
			item.Attachments = append(item.Attachments, transport.TextMessageAttachment{Id: attachment.ID, OriginalName: attachment.OriginalName, ByteSize: attachment.ByteSize})
		}
		if value.MentionUserIDs != nil {
			item.MentionUserIds = append([]string{}, value.MentionUserIDs...)
		}
	}
	return item
}
func writeError(writer http.ResponseWriter, request *http.Request, status int, code, message string) {
	writer.Header().Set("Content-Type", "application/json; charset=utf-8")
	writer.WriteHeader(status)
	_ = json.NewEncoder(writer).Encode(map[string]any{"error": map[string]string{"code": code, "message": message, "request_id": requestid.From(request.Context())}})
}
