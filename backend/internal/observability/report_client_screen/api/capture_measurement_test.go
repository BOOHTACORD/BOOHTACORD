package reportscreenapi

import (
	"net/http/httptest"
	"strings"
	"testing"

	httpmetrics "voice-platform/backend/internal/observability/http_metrics"
)

func TestCapturedFPSAcceptsBoundedSenderIntervalOnly(t *testing.T) {
	recorder := httpmetrics.New()
	handler := NewSubmitHandler(recorder, nil)
	valid := `{"platform":"desktop_web","direction":"sender","state":"playing","stats_source":"webrtc_interval","stats_window_ms":1000,"captured_fps":45}`
	cases := []struct {
		body   string
		status int
	}{
		{valid, 204},
		{strings.Replace(valid, `"captured_fps":45`, `"captured_fps":241`, 1), 400},
		{strings.Replace(valid, `"sender"`, `"receiver"`, 1), 400},
		{strings.Replace(valid, `"stats_window_ms":1000,`, "", 1), 400},
	}
	for _, tc := range cases {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest("POST", "/", strings.NewReader(tc.body)))
		if rec.Code != tc.status {
			t.Fatalf("got %d want %d", rec.Code, tc.status)
		}
	}
	samples := recorder.ClientScreenSnapshot()
	if len(samples) != 1 {
		t.Fatalf("expected one sender, got %d", len(samples))
	}
	for _, a := range measurementAttributes(samples[0].Report.Measurement) {
		if a.Key == "media.captured_fps" && a.Value.AsFloat64() == 45 {
			return
		}
	}
	t.Fatal("missing measured capture FPS trace attribute")
}
