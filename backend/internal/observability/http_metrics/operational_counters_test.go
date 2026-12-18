package httpmetrics

import (
	"context"
	"reflect"
	"strconv"
	"strings"
	"testing"

	"go.opentelemetry.io/otel"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
)

func TestOperationalCountersMirrorTheSameBoundedOutcomes(t *testing.T) {
	reader := sdkmetric.NewManualReader()
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	previous := otel.GetMeterProvider()
	otel.SetMeterProvider(provider)
	t.Cleanup(func() {
		otel.SetMeterProvider(previous)
		_ = provider.Shutdown(context.Background())
	})
	recorder := New()
	recorder.ObserveClientUpdateCheck("windows", "published")
	recorder.ObserveClientUpdateCheck("windows", "published")
	recorder.ObserveClientUpdateCheck("private-account", "private-path")
	for _, outcome := range []string{"replayed", "resync_required", "rejected", "private-account"} {
		recorder.ObserveRealtimeReconnectOutcome(outcome)
	}
	recorder.UploadFailed("too_large")
	recorder.UploadFailed("private-path")
	recorder.ObserveVoiceSFURevocation(2, 1, true)
	recorder.ObserveVoiceSFURevocation(0, 0, false)
	want := map[string]map[string]int64{
		"voice_platform_client_update_checks_total": {
			`platform="windows",result="published"`: 2,
			`platform="unknown",result="unknown"`:   1,
		},
		"voice_platform_realtime_reconnect_outcomes_total": {
			`outcome="replayed"`: 1, `outcome="resync_required"`: 1, `outcome="rejected"`: 1,
		},
		"voice_platform_upload_failures_total": {
			`reason="too_large"`: 1, `reason="internal"`: 1,
		},
		"voice_platform_voice_sfu_revocations_total": {
			`outcome="confirmed"`: 2, `outcome="pending"`: 1, `outcome="failed"`: 1,
		},
	}
	native := scrapeMetrics(recorder)
	var collected metricdata.ResourceMetrics
	if err := reader.Collect(t.Context(), &collected); err != nil {
		t.Fatal(err)
	}
	actual := map[string]map[string]int64{}
	for _, scope := range collected.ScopeMetrics {
		for _, instrument := range scope.Metrics {
			if _, ok := want[instrument.Name]; !ok {
				continue
			}
			sum, ok := instrument.Data.(metricdata.Sum[int64])
			if !ok || !sum.IsMonotonic || sum.Temporality != metricdata.CumulativeTemporality {
				t.Fatalf("%s is not a cumulative monotonic counter", instrument.Name)
			}
			series := map[string]int64{}
			for _, point := range sum.DataPoints {
				labels := []string{}
				for _, attr := range point.Attributes.ToSlice() {
					labels = append(labels, string(attr.Key)+`="`+attr.Value.AsString()+`"`)
				}
				key := strings.Join(labels, ",")
				series[key] = point.Value
				if strings.Contains(key, "private-") {
					t.Fatalf("unbounded attribute in %s", instrument.Name)
				}
			}
			actual[instrument.Name] = series
		}
	}
	if !reflect.DeepEqual(actual, want) {
		t.Fatalf("OTLP outcomes = %v, want %v", actual, want)
	}
	for name, points := range want {
		for labels, count := range points {
			expected := name + "{" + labels + "} " + strconv.FormatInt(count, 10)
			if !strings.Contains(native, expected) {
				t.Errorf("native exposition lacks %s", expected)
			}
		}
	}
}
