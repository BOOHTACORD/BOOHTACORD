package sessionapi

import (
	"encoding/json"
	"errors"
	"net/http"
	auth "voice-platform/backend/internal/identity/authenticate_session"
	"voice-platform/backend/internal/security/request_id"
)

func writeSessionUnavailable(w http.ResponseWriter, r *http.Request, err error) bool {
	if !errors.Is(err, auth.ErrUnavailable) {
		return false
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Retry-After", "1")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusServiceUnavailable)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]string{"code": "SESSION_UNAVAILABLE", "message": "Проверка сессии временно недоступна", "request_id": requestid.From(r.Context())}})
	return true
}
