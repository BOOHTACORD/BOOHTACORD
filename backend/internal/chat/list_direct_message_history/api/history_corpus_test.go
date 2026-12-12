package listdirectmessagehistoryapi

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"testing"

	listdirectmessagehistory "voice-platform/backend/internal/chat/list_direct_message_history"
	"voice-platform/backend/internal/chat/list_direct_message_history/transport"
	"voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
)

type historyCorpus struct {
	Cases []historyCorpusCase `json:"cases"`
}

type historyCorpusCase struct {
	Name    string          `json:"name"`
	Schema  string          `json:"schema"`
	Payload json.RawMessage `json:"payload"`
	Seed    json.RawMessage `json:"seed"`
}

// TestHandlerEmitsCorpusFixtures proves the handler's real HTTP response equals the
// shared corpus payload as decoded JSON: both sides are decoded with json.Number and
// compared structure-by-structure, so this is a semantic comparison of JSON values
// (numeric literals preserved, key order and whitespace irrelevant), not a
// byte-for-byte comparison of the two documents. Conformance of that payload to the
// exact OpenAPI schema is verified separately by tools/verify/openapi_parity with the
// standard Draft 2020-12 validator.
func TestHandlerEmitsCorpusFixtures(t *testing.T) {
	data, err := os.ReadFile("../../../../../contracts/direct-message-history.fixtures.json")
	if err != nil {
		t.Fatal(err)
	}
	var corpus historyCorpus
	if err := json.Unmarshal(data, &corpus); err != nil {
		t.Fatal(err)
	}
	var seeded []historyCorpusCase
	for _, testCase := range corpus.Cases {
		if len(testCase.Seed) > 0 {
			seeded = append(seeded, testCase)
		}
	}
	if len(seeded) == 0 {
		t.Fatal("history corpus has no seeded producer cases")
	}
	for _, testCase := range seeded {
		t.Run(testCase.Name, func(t *testing.T) {
			var payload any
			payloadDecoder := json.NewDecoder(bytes.NewReader(testCase.Payload))
			payloadDecoder.UseNumber()
			if err := payloadDecoder.Decode(&payload); err != nil {
				t.Fatal(err)
			}
			var seed transport.DirectMessageMessagePage
			if err := json.Unmarshal(testCase.Seed, &seed); err != nil {
				t.Fatal(err)
			}
			handler := NewHandler(listerFunc(func(_ context.Context, _ listdirectmessagehistory.Input) (listdirectmessagehistory.Result, error) {
				return corpusResult(seed), nil
			}))
			request := httptest.NewRequest(http.MethodGet, "/api/v1/direct-messages/22222222-2222-4222-8222-222222222222/messages", nil)
			request = request.WithContext(sessionapi.WithPrincipal(request.Context(), authenticatesession.Principal{AccountID: "11111111-1111-4111-8111-111111111111"}))
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, request)
			if recorder.Code != http.StatusOK {
				t.Fatalf("status %d body %q", recorder.Code, recorder.Body.String())
			}
			body := recorder.Body.Bytes()
			var emitted any
			emittedDecoder := json.NewDecoder(bytes.NewReader(body))
			emittedDecoder.UseNumber()
			if err := emittedDecoder.Decode(&emitted); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(emitted, payload) {
				t.Fatalf("emitted %s does not match fixture %s", body, testCase.Payload)
			}
		})
	}
}

func corpusResult(page transport.DirectMessageMessagePage) listdirectmessagehistory.Result {
	result := listdirectmessagehistory.Result{}
	if page.NextCursor != nil {
		result.NextCursor = *page.NextCursor
	}
	for _, value := range page.Messages {
		message := listdirectmessagehistory.Message{
			ID: value.Id, DirectMessageID: value.DirectMessageId, AuthorID: value.AuthorId,
			ClientMessageID: value.ClientMessageId, Body: value.Body,
			CreatedAt: value.CreatedAt, EditedAt: value.EditedAt, Revision: int(value.Revision),
			Deleted: value.Deleted,
		}
		if value.ReplyToId != nil {
			message.ReplyToID = *value.ReplyToId
		}
		if value.ReplyPreview != nil {
			message.ReplyPreview = &listdirectmessagehistory.ReplyPreview{
				ID: value.ReplyPreview.Id, AuthorID: value.ReplyPreview.AuthorId,
				Body: value.ReplyPreview.Body, Deleted: value.ReplyPreview.Deleted,
			}
		}
		for _, attachment := range value.Attachments {
			message.Attachments = append(message.Attachments, listdirectmessagehistory.Attachment{ID: attachment.Id, OriginalName: attachment.OriginalName, ByteSize: attachment.ByteSize})
		}
		message.MentionUserIDs = append(message.MentionUserIDs, value.MentionUserIds...)
		result.Messages = append(result.Messages, message)
	}
	return result
}
