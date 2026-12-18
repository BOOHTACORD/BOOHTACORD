package logoutapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"go.opentelemetry.io/otel/trace"
	"voice-platform/backend/internal/identity/authenticate_session"
	"voice-platform/backend/internal/identity/session"
	bindflow "voice-platform/backend/internal/observability/bind_flow"
	correlatesession "voice-platform/backend/internal/observability/correlate_session"
	requestid "voice-platform/backend/internal/security/request_id"
)

type SessionAuthenticator interface {
	Authenticate(context.Context, string) (authenticatesession.Principal, error)
}

func allowAccountLogout(w http.ResponseWriter, r *http.Request, authenticators []SessionAuthenticator) bool {
	expected := r.Header.Get("X-Account-ID")
	if expected == "" {
		return true
	}
	w.Header().Set("Cache-Control", "no-store")
	if len(authenticators) != 1 {
		accountChanged(w, r)
		return false
	}
	cookie, err := r.Cookie(session.CookieName)
	if err != nil {
		w.WriteHeader(http.StatusNoContent)
		return false
	}
	principal, err := authenticators[0].Authenticate(r.Context(), cookie.Value)
	if errors.Is(err, authenticatesession.ErrUnauthenticated) {
		// Revoke the exact inactive cookie too: expiry can precede lease/outbox
		// cleanup. This does not authorize any read or rewrite a newer cookie.
		return true
	}
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		return false
	}
	if principal.AccountID != expected {
		accountChanged(w, r)
		return false
	}
	trace.SpanFromContext(r.Context()).SetAttributes(
		correlatesession.NamedAttributes(principal.AccountID, principal.SessionDigest, principal.DisplayName)...)
	if identity := correlatesession.Attributes(principal.AccountID, principal.SessionDigest); len(identity) > 1 {
		bindflow.Bind(r.Context(), r.Header, identity[1].Value.AsString())
	}
	return true
}

func accountChanged(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusConflict)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]string{
		"code": "SESSION_ACCOUNT_CHANGED", "message": "Аккаунт изменился. Обновите страницу.", "request_id": requestid.From(r.Context()),
	}})
}
