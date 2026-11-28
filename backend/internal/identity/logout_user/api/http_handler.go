package logoutapi

import (
	"context"
	"net/http"

	"voice-platform/backend/internal/identity/session"
)

type Logouter interface {
	Logout(context.Context, string) error
}

func NewHandler(logouter Logouter, authenticators ...SessionAuthenticator) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodPost {
			writer.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		if !allowAccountLogout(writer, request, authenticators) {
			return
		}

		cookie, err := request.Cookie(session.CookieName)
		if err == nil {
			if err := logouter.Logout(request.Context(), cookie.Value); err != nil {
				writer.WriteHeader(http.StatusInternalServerError)
				return
			}
		}

		// A delayed guarded response must not clear a newer login's cookie.
		// Revocation is authoritative; legacy callers retain cookie clearing.
		if request.Header.Get("X-Account-ID") == "" {
			session.ClearCookie(writer)
		}
		writer.Header().Set("Cache-Control", "no-store")
		writer.WriteHeader(http.StatusNoContent)
	})
}
