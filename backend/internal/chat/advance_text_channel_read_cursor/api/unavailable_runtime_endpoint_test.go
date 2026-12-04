//go:build tracing_runtime

package advancetextchannelreadcursorapi

import (
	"net"
	"net/url"
	"os"
	"strings"
	"testing"
)

func privateQAEndpoint(t *testing.T, name string) string {
	t.Helper()
	value := os.Getenv(name)
	u, err := url.Parse(value)
	if err != nil || u.Scheme != "http" || u.User != nil {
		t.Fatal("isolated HTTP endpoint required")
	}
	ip := net.ParseIP(u.Hostname())
	if u.Hostname() != "localhost" && (ip == nil || !ip.IsLoopback()) {
		t.Fatal("only loopback QA endpoints allowed")
	}
	return strings.TrimRight(value, "/")
}
