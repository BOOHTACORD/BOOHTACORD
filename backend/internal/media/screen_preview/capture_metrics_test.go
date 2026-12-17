package screenpreview

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"go.opentelemetry.io/otel"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
)

type metricCaptureStub struct {
	captureStub
	latestErr error
}

func (capture *metricCaptureStub) Latest(context.Context, string, string) (CaptureFrame, error) {
	return capture.frame, capture.latestErr
}

type metricStoreStub struct {
	testStore
	captureErr error
}

func (store *metricStoreStub) Capture(lease, generation, fingerprint string, body []byte) (uint64, bool, error) {
	if store.captureErr != nil {
		return 0, false, store.captureErr
	}
	return store.testStore.Capture(lease, generation, fingerprint, body)
}

func TestCapturePollExportsBoundedPublicationOutcomes(t *testing.T) {
	previous := otel.GetMeterProvider()
	reader := sdkmetric.NewManualReader()
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	otel.SetMeterProvider(provider)
	t.Cleanup(func() { otel.SetMeterProvider(previous); _ = provider.Shutdown(t.Context()) })

	store, capturer, hints := &metricStoreStub{}, &metricCaptureStub{}, &hintsStub{}
	channelID, leaseID := uuid.NewString(), uuid.NewString()
	service, err := New(testAuthority{owner: true, channel: channelID}, &testPublication{track: "private-track"}, store, capturer, hints)
	if err != nil {
		t.Fatal(err)
	}
	ctx := t.Context()
	if err := service.PollCaptures(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Begin(ctx, Principal{}, leaseID); err != nil {
		t.Fatal(err)
	}
	valid := CaptureFrame{Fingerprint: "private-fingerprint", JPEG: validCaptureJPEG(t)}
	for _, step := range []struct {
		name      string
		frame     CaptureFrame
		latestErr error
		storeErr  error
		wantErr   error
	}{
		{name: "published", frame: valid},
		{name: "unchanged", frame: valid},
		{name: "no update", latestErr: ErrNoUpdate},
		{name: "invalid frame", frame: CaptureFrame{JPEG: []byte("invalid")}},
		{name: "capture unavailable", latestErr: errors.New("private capture failure"), wantErr: ErrUnavailable},
		{name: "superseded", frame: valid, storeErr: ErrStaleGeneration},
		{name: "store unavailable", frame: valid, storeErr: errors.New("private store failure"), wantErr: ErrUnavailable},
	} {
		t.Run(step.name, func(t *testing.T) {
			capturer.frame, capturer.latestErr, store.captureErr = step.frame, step.latestErr, step.storeErr
			if err := service.PollCaptures(ctx); !errors.Is(err, step.wantErr) {
				t.Fatalf("got %v, want %v", err, step.wantErr)
			}
		})
	}
	if _, err := service.Begin(ctx, Principal{}, leaseID); err != nil || hints.updated != 2 || store.revision != 1 {
		t.Fatalf("existing frame heartbeat changed behavior: %v, hints=%d, revision=%d", err, hints.updated, store.revision)
	}
	var result metricdata.ResourceMetrics
	if err := reader.Collect(ctx, &result); err != nil {
		t.Fatal(err)
	}
	counts, durations := map[string]int64{}, map[string]uint64{}
	for _, scope := range result.ScopeMetrics {
		for _, instrument := range scope.Metrics {
			switch instrument.Name {
			case "boohtacord.screen.preview.capture.operations":
				for _, point := range instrument.Data.(metricdata.Sum[int64]).DataPoints {
					if point.Attributes.Len() != 1 {
						t.Fatalf("unexpected counter attributes: %v", point.Attributes)
					}
					outcome, _ := point.Attributes.Value("outcome")
					counts[outcome.AsString()] += point.Value
				}
			case "boohtacord.screen.preview.capture.duration":
				for _, point := range instrument.Data.(metricdata.Histogram[float64]).DataPoints {
					if point.Attributes.Len() != 1 || point.Sum < 0 {
						t.Fatalf("invalid duration: %v", point)
					}
					outcome, _ := point.Attributes.Value("outcome")
					durations[outcome.AsString()] += point.Count
				}
			}
		}
	}
	for _, outcome := range []string{"published", "unchanged", "no_update", "invalid_frame", "capture_unavailable", "superseded", "store_unavailable"} {
		if counts[outcome] != 1 || durations[outcome] != 1 {
			t.Errorf("%s: count=%d, duration observations=%d", outcome, counts[outcome], durations[outcome])
		}
	}
	if len(counts) != 7 || len(durations) != 7 {
		t.Fatalf("unexpected metrics: %v / %v", counts, durations)
	}
}
