package screentelemetryrelay

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/jackc/pgx/v5"
	"go.opentelemetry.io/otel"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
	presencepostgres "voice-platform/backend/internal/media/screen_viewer_presence/postgres"
)

type ownerLookupDatabase struct{ err error }

type ownerLookupRow struct{ err error }

func (database ownerLookupDatabase) QueryRow(context.Context, string, ...any) presencepostgres.Row {
	return ownerLookupRow{err: database.err}
}

func (row ownerLookupRow) Scan(...any) error { return row.err }

func TestOwnerAuthorizationResultPreservesDeniedOutcome(t *testing.T) {
	previous := otel.GetMeterProvider()
	reader := sdkmetric.NewManualReader()
	provider := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	otel.SetMeterProvider(provider)
	defer func() { otel.SetMeterProvider(previous); _ = provider.Shutdown(t.Context()) }()

	cases := []struct {
		name     string
		lookup   error
		expected error
	}{
		{"missing or unauthorized owner", pgx.ErrNoRows, ErrDenied},
		{"wrapped denied owner", fmt.Errorf("lookup: %w", pgx.ErrNoRows), ErrDenied},
		{"dependency outage", errors.New("synthetic database outage"), ErrUnavailable},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			publisher := &eventPublisherStub{}
			service, err := New(Dependencies{
				Authority:    presencepostgres.New(ownerLookupDatabase{err: tc.lookup}),
				Publications: publicationStub{}, Watchers: watcherStoreStub{},
				Audience: &audienceStub{}, Sequences: sequenceStub{}, Publisher: publisher,
			})
			if err != nil {
				t.Fatal(err)
			}
			err = service.Publish(t.Context(), Principal{AccountID: ownerAccountID}, ownerLeaseID, validEnvelope())
			if !errors.Is(err, tc.expected) {
				t.Errorf("publish error=%v, expected=%v", err, tc.expected)
			}
			if publisher.calls != 0 {
				t.Fatal("denied or unavailable owner reached realtime publisher")
			}
		})
	}

	var metrics metricdata.ResourceMetrics
	if err := reader.Collect(t.Context(), &metrics); err != nil {
		t.Fatal(err)
	}
	operations := map[string]int64{}
	durations := map[string]uint64{}
	for _, scope := range metrics.ScopeMetrics {
		for _, observed := range scope.Metrics {
			switch values := observed.Data.(type) {
			case metricdata.Sum[int64]:
				if observed.Name == "boohtacord.screen.telemetry.relay.operations" {
					for _, point := range values.DataPoints {
						label, _ := point.Attributes.Value("outcome")
						operations[label.AsString()] += point.Value
					}
				}
			case metricdata.Histogram[float64]:
				if observed.Name == "boohtacord.screen.telemetry.relay.duration" {
					for _, point := range values.DataPoints {
						label, _ := point.Attributes.Value("outcome")
						durations[label.AsString()] += point.Count
					}
				}
			}
		}
	}
	if len(operations) != 2 || operations["denied"] != 2 || operations["unavailable"] != 1 {
		t.Errorf("operation outcomes=%v", operations)
	}
	if len(durations) != 2 || durations["denied"] != 2 || durations["unavailable"] != 1 {
		t.Errorf("duration outcomes=%v", durations)
	}
}
