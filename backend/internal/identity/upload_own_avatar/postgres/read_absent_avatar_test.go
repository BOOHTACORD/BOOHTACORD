package avatarpostgres

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/jackc/pgx/v5"
	"voice-platform/backend/internal/identity/authenticate_session"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
	"voice-platform/backend/internal/identity/read_member_avatar"
	readavatarapi "voice-platform/backend/internal/identity/read_member_avatar/api"
)

func TestReadAvatarMapsAbsentDatabaseRowToNotFound(t *testing.T) {
	for _, test := range []struct {
		name   string
		err    error
		status int
	}{
		{"missing avatar", pgx.ErrNoRows, http.StatusNotFound},
		{"database failure", errors.New("unavailable"), http.StatusInternalServerError},
	} {
		t.Run(test.name, func(t *testing.T) {
			repository := New(&fakeDatabase{row: fakeRow{err: test.err}})
			handler := readavatarapi.NewHandler(readmemberavatar.New(repository, unreadAvatarFiles{t}))
			request := httptest.NewRequest(http.MethodGet, "/api/v1/members/subject/avatar", nil)
			request.SetPathValue("userID", "subject")
			request = request.WithContext(sessionapi.WithPrincipal(request.Context(), authenticatesession.Principal{AccountID: "viewer"}))
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.status {
				t.Fatalf("status = %d, want %d", response.Code, test.status)
			}
		})
	}
}

type unreadAvatarFiles struct{ t *testing.T }

func (files unreadAvatarFiles) ReadPNG(context.Context, string) ([]byte, error) {
	files.t.Fatal("file read without database avatar key")
	return nil, nil
}
