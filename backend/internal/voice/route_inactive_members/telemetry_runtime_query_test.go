//go:build tracing_runtime

package routeinactivemembers

import (
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"
)

func afkQAEndpoint(t *testing.T, name string) string {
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

func waitForAFKMetric(t *testing.T, prometheus, query string) {
	t.Helper()
	endpoint := prometheus + "/api/v1/query?" + url.Values{"query": {query}}.Encode()
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	deadline := time.Now().Add(45 * time.Second)
	for time.Now().Before(deadline) {
		response, err := client.Get(endpoint)
		if err == nil {
			body, _ := io.ReadAll(io.LimitReader(response.Body, 1<<20))
			response.Body.Close()
			var data struct {
				Status string `json:"status"`
				Data   struct {
					Result []struct {
						Value [2]json.RawMessage `json:"value"`
					} `json:"result"`
				} `json:"data"`
			}
			if response.StatusCode == http.StatusOK && json.Unmarshal(body, &data) == nil && data.Status == "success" && len(data.Data.Result) == 1 {
				var value string
				if json.Unmarshal(data.Data.Result[0].Value[1], &value) == nil && value == "1" {
					return
				}
			}
		}
		time.Sleep(time.Second)
	}
	t.Fatal("synthetic AFK transition was not stored in isolated Prometheus")
}
