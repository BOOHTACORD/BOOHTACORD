// Package messageoperation bounds one database write, never a socket or upload stream.
package messageoperation

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"
	"voice-platform/backend/internal/security/request_id"
)

const Timeout = 5 * time.Second

func Start(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(ctx, Timeout)
}
func WriteUnavailable(w http.ResponseWriter, r *http.Request, err error) bool {
	if !errors.Is(err, context.DeadlineExceeded) {
		return false
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Retry-After", "1")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusServiceUnavailable)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]string{"code": "MESSAGE_UNAVAILABLE", "message": "Отправка сообщения временно недоступна", "request_id": requestid.From(r.Context())}})
	return true
}
