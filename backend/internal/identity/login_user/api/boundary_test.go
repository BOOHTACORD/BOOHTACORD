package loginapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestBoundaryIncludesUpstreamGateAndNeverExtendsCallerDeadline(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
	defer cancel()
	parent, _ := ctx.Deadline()
	done := false
	handler := Boundary(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		deadline, ok := r.Context().Deadline()
		if !ok || deadline.After(parent) {
			t.Fatal("caller deadline extended")
		}
		<-r.Context().Done()
		done = true
		w.WriteHeader(503)
	}))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest("POST", "/api/v1/auth/login", nil).WithContext(ctx))
	if !done || response.Code != 503 || response.Header().Get("Retry-After") != "1" ||
		response.Header().Get("Cache-Control") != "no-store" || response.Header().Get("Connection") != "close" || len(response.Result().Cookies()) != 0 {
		t.Fatal("upstream admission must share the bounded, cookieless retry contract")
	}
}

type readDeadlineWriter struct {
	*httptest.ResponseRecorder
	deadlines []time.Time
}

func (w *readDeadlineWriter) SetReadDeadline(at time.Time) error {
	w.deadlines = append(w.deadlines, at)
	return nil
}

func TestBoundaryBoundsBodyReadAndClearsDeadlineForKeepalive(t *testing.T) {
	w := &readDeadlineWriter{ResponseRecorder: httptest.NewRecorder()}
	handler := Boundary(Boundary(http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
		writer.Header().Set("Retry-After", "7")
		writer.WriteHeader(503)
	})))
	handler.ServeHTTP(w, httptest.NewRequest("POST", "/api/v1/auth/login", nil))
	if len(w.deadlines) != 4 || w.deadlines[0].IsZero() || w.deadlines[1].After(w.deadlines[0]) ||
		!w.deadlines[2].IsZero() || !w.deadlines[3].IsZero() || w.Header().Get("Retry-After") != "7" {
		t.Fatal("nested boundary must preserve the earliest budget, clear read deadlines and retain explicit retry")
	}
}

func TestBoundaryDoesNotEmitConnectionHeaderForHTTP2(t *testing.T) {
	response := httptest.NewRecorder()
	request := httptest.NewRequest("POST", "/api/v1/auth/login", nil)
	request.ProtoMajor = 2
	Boundary(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(503)
	})).ServeHTTP(response, request)
	if response.Header().Get("Connection") != "" || response.Header().Get("Retry-After") != "1" {
		t.Fatal("HTTP2 must retain retry without a forbidden connection-specific header")
	}
}
