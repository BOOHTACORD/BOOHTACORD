package aggregate

import (
	"context"
	"testing"

	"go.opentelemetry.io/otel/sdk/metric/metricdata"
)

func TestSenderCaptureRateHasSeparateStage(t *testing.T) {
	m, reader := fixture(t)
	age, captured, encoded, target := 100.0, 60.0, 42.0, 60.0
	m.Observe(context.Background(), Sample{
		Platform: "desktop_web", Direction: "sender", Age: &age,
		Captured: &captured, Encoded: &encoded, TargetFPS: &target,
	})
	points := collect(t, reader)["boohtacord_media_fps"].Data.(metricdata.Histogram[float64]).DataPoints
	stages := map[string]float64{}
	for _, point := range points {
		stage, _ := point.Attributes.Value("stage")
		stages[stage.AsString()] = point.Sum
	}
	if len(stages) != 2 || stages["captured"] != 60 || stages["encoded"] != 42 {
		t.Fatalf("unexpected stage observations: %v", stages)
	}
}
