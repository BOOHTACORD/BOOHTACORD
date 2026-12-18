package reportscreenapi

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"

	"go.opentelemetry.io/otel"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
	httpmetrics "voice-platform/backend/internal/observability/http_metrics"
)

func TestAcceptedReportReachesOTELAndRejectedReportDoesNot(t *testing.T) {
	reader := sdkmetric.NewManualReader()
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	old := otel.GetMeterProvider()
	otel.SetMeterProvider(provider)
	t.Cleanup(func() { otel.SetMeterProvider(old); _ = provider.Shutdown(context.Background()) })
	recorder := httpmetrics.New()
	handler := NewSubmitHandler(recorder, nil)
	for _, test := range []struct {
		body   string
		status int
	}{
		{`{"platform":"desktop_web","direction":"receiver","state":"playing","rtt_ms":42,"dropped_frames":4,"sample_age_ms":100}`, 204},
		{`{"platform":"desktop_web","direction":"receiver","state":"playing","rtt_ms":95,"dropped_frames":12,"sample_age_ms":6000}`, 204},
		{`{"platform":"desktop_web","direction":"receiver","state":"playing","rtt_ms":-1}`, 400},
		{`{"platform":"desktop_web","direction":"connection","state":"playing","rtt_ms":12}`, 204},
	} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest("POST", "/", strings.NewReader(test.body)))
		if response.Code != test.status {
			t.Fatal(response.Code)
		}
	}
	private := httptest.NewRecorder()
	recorder.Handler().ServeHTTP(private, httptest.NewRequest("GET", "/metrics", nil))
	for _, expected := range []string{
		`voice_platform_client_screen_reports_total{direction="receiver",platform="desktop_web",state="playing"} 2`,
		`voice_platform_client_screen_rtt_ms_count{direction="receiver",platform="desktop_web"} 2`,
		`voice_platform_client_screen_rtt_ms_sum{direction="receiver",platform="desktop_web"} 137`,
		`voice_platform_client_screen_dropped_frames_count{direction="receiver",platform="desktop_web"} 2`,
		`voice_platform_client_screen_dropped_frames_sum{direction="receiver",platform="desktop_web"} 16`,
	} {
		if !strings.Contains(private.Body.String(), expected) {
			t.Fatalf("missing private metric %q", expected)
		}
	}
	if strings.Contains(private.Body.String(), `direction="connection"`) {
		t.Fatal("connection-only sample entered private screen metrics")
	}
	var data metricdata.ResourceMetrics
	if err := reader.Collect(context.Background(), &data); err != nil {
		t.Fatal(err)
	}
	found, dropped := false, false
	freshness := map[string]int64{}
	for _, scope := range data.ScopeMetrics {
		for _, metric := range scope.Metrics {
			if metric.Name == "boohtacord_media_reports" {
				for _, point := range metric.Data.(metricdata.Sum[int64]).DataPoints {
					value, _ := point.Attributes.Value("freshness")
					freshness[value.AsString()] += point.Value
				}
			}
			if metric.Name == "boohtacord_media_dropped_frames" {
				points := metric.Data.(metricdata.Histogram[float64]).DataPoints
				if len(points) != 1 || points[0].Count != 1 || points[0].Sum != 4 {
					t.Fatal(points)
				}
				dropped = true
			}
			if metric.Name == "boohtacord_media_rtt_milliseconds" {
				points := metric.Data.(metricdata.Histogram[float64]).DataPoints
				if len(points) != 1 || points[0].Count != 1 || points[0].Sum != 42 {
					t.Fatal(points)
				}
				found = true
			}
		}
	}
	if len(freshness) != 2 || freshness["fresh"] != 1 || freshness["stale"] != 1 {
		t.Fatalf("unexpected OTLP report population: %v", freshness)
	}
	if !found || !dropped {
		t.Fatal("accepted QoE did not reach existing OTEL exporter channel")
	}
}
