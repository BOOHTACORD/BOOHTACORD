package reportscreenapi

import (
	"net/http/httptest"
	"strings"
	"testing"
	httpmetrics "voice-platform/backend/internal/observability/http_metrics"
)

func TestSenderIntervalReport(t *testing.T) {
	recorder := httpmetrics.New()
	handler := NewSubmitHandler(recorder, nil)
	valid := `{"platform":"desktop_web","direction":"sender","state":"playing","collection_state":"hidden","stats_source":"webrtc_interval","stats_window_ms":1000,"captured_fps":42,"sent_fps":0}`
	for _, tc := range []struct {
		body   string
		status int
	}{
		{valid, 204},
		{strings.Replace(valid, "hidden", "inactive", 1), 204},
		{strings.Replace(valid, "sender", "receiver", 1), 400},
		{strings.Replace(valid, `"stats_window_ms":1000,`, "", 1), 400},
		{strings.Replace(valid, `"sent_fps":0`, `"sent_fps":241`, 1), 400},
	} {
		r := httptest.NewRecorder()
		handler.ServeHTTP(r, httptest.NewRequest("POST", "/", strings.NewReader(tc.body)))
		if r.Code != tc.status {
			t.Fatalf("status %d want %d", r.Code, tc.status)
		}
	}
	for _, a := range measurementAttributes(recorder.ClientScreenSnapshot()[0].Report.Measurement) {
		if a.Key == "media.sent_fps" && a.Value.AsFloat64() == 0 {
			return
		}
	}
	t.Fatal("missing measured zero sent FPS")
}
