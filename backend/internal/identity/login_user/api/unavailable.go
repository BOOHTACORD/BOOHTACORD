package loginapi

import (
	"context"
	"errors"
	"net"
	"net/http"

	loginuser "voice-platform/backend/internal/identity/login_user"
)

func writeUnavailable(w http.ResponseWriter, r *http.Request, err error) bool {
	var timeout net.Error
	readTimeout := errors.As(err, &timeout) && timeout.Timeout()
	if !errors.Is(err, loginuser.ErrUnavailable) && !errors.Is(err, context.DeadlineExceeded) &&
		!errors.Is(err, context.Canceled) && !readTimeout {
		return false
	}
	w.Header().Set("Retry-After", "1")
	writeError(w, r, http.StatusServiceUnavailable, "AUTH_UNAVAILABLE", "Вход недоступен. Повторите вручную через 1 с.")
	return true
}
