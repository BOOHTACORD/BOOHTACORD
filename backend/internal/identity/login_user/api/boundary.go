package loginapi

import (
	"context"
	"net/http"
	"time"
)

const LoginTimeout = 5 * time.Second

// Boundary also wraps the maintenance gate in composition, so neither that
// lookup nor request-body reading can outlive the login operation's budget.
// Work stays synchronous: cancellation never detaches a verifier or DB write.
func Boundary(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), LoginTimeout)
		defer cancel()
		w.Header().Set("Cache-Control", "no-store")
		controller := http.NewResponseController(w)
		deadline, _ := ctx.Deadline()
		if controller.SetReadDeadline(deadline) == nil {
			defer controller.SetReadDeadline(time.Time{})
		}
		next.ServeHTTP(retryWriter{ResponseWriter: w, http1: r.ProtoMajor == 1}, r.WithContext(ctx))
	})
}

type retryWriter struct {
	http.ResponseWriter
	http1 bool
}

func (w retryWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }
func (w retryWriter) WriteHeader(status int) {
	if status >= http.StatusBadRequest {
		if w.Header().Get("Retry-After") == "" {
			if status == http.StatusServiceUnavailable {
				w.Header().Set("Retry-After", "1")
			}
		}
		// Go otherwise drains an unread HTTP1 body while flushing the buffered
		// response, after our read deadline was cleared. This also covers an
		// upstream admission/validation rejection before the body was consumed.
		if w.http1 {
			w.Header().Set("Connection", "close")
		}
	}
	w.ResponseWriter.WriteHeader(status)
}
