package loginapi

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	loginuser "voice-platform/backend/internal/identity/login_user"
)

func TestLoginHasServerDeadline(t *testing.T) {
	bounded := false
	handler := NewHandler(loginerFunc(func(ctx context.Context, _ loginuser.Input) (loginuser.Result, error) {
		deadline, ok := ctx.Deadline()
		bounded = ok && time.Until(deadline) > 0 && time.Until(deadline) <= 5*time.Second
		return loginuser.Result{}, loginuser.ErrInvalidCredentials
	}))
	response := loginRequest(handler, "synthetic", "synthetic", "192.0.2.1:1")
	if response.Code != 401 || !bounded {
		t.Fatal("login must inherit a bounded server context without changing credential failures")
	}
}

func TestStalledBodyGetsBoundedResponseOverRealHTTP(t *testing.T) {
	for _, test := range []struct {
		prefix, code string
		status       int
	}{
		{"{", "AUTH_UNAVAILABLE", 503},
		{"]", "VALIDATION_FAILED", 400},
	} {
		t.Run(test.code, func(t *testing.T) {
			calls := 0
			login := NewHandler(loginerFunc(func(context.Context, loginuser.Input) (loginuser.Result, error) {
				calls++
				return loginuser.Result{}, loginuser.ErrInvalidCredentials
			}))
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				ctx, cancel := context.WithTimeout(r.Context(), 50*time.Millisecond)
				defer cancel()
				login.ServeHTTP(w, r.WithContext(ctx))
			}))
			defer server.Close()
			conn, err := net.Dial("tcp", strings.TrimPrefix(server.URL, "http://"))
			if err != nil {
				t.Fatal(err)
			}
			defer conn.Close()
			if err := conn.SetDeadline(time.Now().Add(2 * time.Second)); err != nil {
				t.Fatal(err)
			}
			_, err = fmt.Fprintf(conn, "POST /api/v1/auth/login HTTP/1.1\r\nHost: localhost\r\nContent-Length: 100\r\nConnection: keep-alive\r\n\r\n%s", test.prefix)
			if err != nil {
				t.Fatal(err)
			}
			response, err := http.ReadResponse(bufio.NewReader(conn), nil)
			if err != nil {
				t.Fatalf("stalled body received no bounded response: %v", err)
			}
			defer response.Body.Close()
			body, err := io.ReadAll(response.Body)
			if err != nil || response.StatusCode != test.status || !response.Close || calls != 0 || !strings.Contains(string(body), test.code) {
				t.Fatalf("body deadline response: status=%d calls=%d read_error=%v", response.StatusCode, calls, err)
			}
		})
	}
}

func TestLoginDeadlineAndCancellationAreRetryableWithoutCookie(t *testing.T) {
	for _, lateSuccess := range []bool{false, true} {
		t.Run(fmt.Sprint(lateSuccess), func(t *testing.T) {
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			handler := NewHandler(loginerFunc(func(context.Context, loginuser.Input) (loginuser.Result, error) {
				cancel()
				if lateSuccess {
					return loginuser.Result{Token: "synthetic", ExpiresAt: time.Now().Add(time.Hour)}, nil
				}
				return loginuser.Result{}, fmt.Errorf("synthetic: %w", context.DeadlineExceeded)
			}))
			request := httptest.NewRequest("POST", "/api/v1/auth/login", strings.NewReader(`{"login":"synthetic","password":"synthetic"}`)).WithContext(ctx)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != 503 || response.Header().Get("Retry-After") != "1" ||
				response.Header().Get("Cache-Control") != "no-store" || len(response.Result().Cookies()) != 0 ||
				!strings.Contains(response.Body.String(), `"AUTH_UNAVAILABLE"`) {
				t.Fatalf("safe cancellation contract: status=%d cookies=%d", response.Code, len(response.Result().Cookies()))
			}
		})
	}
}
