//go:build tracing_runtime

package testscenario

import (
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"testing"
	"time"
)

func WaitNotificationMetric(t *testing.T, expression string, want float64) {
	t.Helper()
	base, err := url.Parse(os.Getenv("TRACE_QA_PROMETHEUS_URL"))
	if err != nil || base.Scheme != "http" || base.Hostname() != "127.0.0.1" || base.Port() == "" || base.User != nil || base.Path != "" || base.RawQuery != "" || base.Fragment != "" {
		t.Fatal("owned loopback Prometheus required")
	}
	query := base.JoinPath("api/v1/query")
	query.RawQuery = url.Values{"query": {expression}}.Encode()
	client := &http.Client{Timeout: 2 * time.Second}
	deadline := time.Now().Add(22 * time.Second)
	for time.Now().Before(deadline) {
		request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, query.String(), nil)
		if err != nil {
			t.Fatal(err)
		}
		response, err := client.Do(request)
		if err == nil {
			var body struct {
				Status string
				Data   struct {
					Result []struct{ Value []json.RawMessage }
				}
			}
			err := json.NewDecoder(response.Body).Decode(&body)
			response.Body.Close()
			if err == nil && response.StatusCode == 200 && body.Status == "success" && len(body.Data.Result) == 1 && len(body.Data.Result[0].Value) == 2 {
				var value string
				if json.Unmarshal(body.Data.Result[0].Value[1], &value) == nil {
					if n, err := strconv.ParseFloat(value, 64); err == nil && n == want {
						t.Logf("QA_STORED_NOTIFICATION_METRIC %s %g", expression, want)
						return
					}
				}
			}
		}
		time.Sleep(500 * time.Millisecond)
	}
	t.Fatalf("owned remote Prometheus lacks expected notification series %s=%g", expression, want)
}
