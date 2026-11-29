package run_profile

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"strings"
)

type afterCommitTransport struct {
	base      http.RoundTripper
	cancel    context.CancelFunc
	committed chan struct{}
}

func (t afterCommitTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	response, err := t.base.RoundTrip(r)
	if err == nil && r.Method == "POST" && strings.HasSuffix(r.URL.Path, "/messages") && response.StatusCode == 201 {
		raw, e := io.ReadAll(response.Body)
		response.Body.Close()
		if e != nil {
			return nil, e
		}
		response.Body = io.NopCloser(bytes.NewReader(raw))
		t.cancel()
		close(t.committed)
	}
	return response, err
}
