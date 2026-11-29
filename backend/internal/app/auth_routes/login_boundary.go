package authroutes

import (
	"net/http"
	loginapi "voice-platform/backend/internal/identity/login_user/api"
)

// BoundLogin wraps the Origin check as well as maintenance/body/account work.
// Every other route retains its existing request and connection policy.
func BoundLogin(next http.Handler) http.Handler {
	bounded := loginapi.Boundary(next)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && r.URL.Path == "/api/v1/auth/login" {
			bounded.ServeHTTP(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}
