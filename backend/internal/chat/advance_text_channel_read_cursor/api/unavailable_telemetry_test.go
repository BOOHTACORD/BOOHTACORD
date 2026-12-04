package advancetextchannelreadcursorapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/codes"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	readcursor "voice-platform/backend/internal/chat/advance_text_channel_read_cursor"
)

func TestUnavailableCursorHasBoundedTelemetryWithoutChangingHTTP(t *testing.T) {
	cases := []struct {
		name        string
		err         error
		status      int
		unavailable bool
	}{
		{"unavailable", readcursor.ErrChannelUnavailable, http.StatusNotFound, true},
		{"invalid", readcursor.ErrInvalidInput, http.StatusBadRequest, false},
		{"dependency", errors.New("synthetic dependency failure"), http.StatusInternalServerError, false},
		{"success", nil, http.StatusOK, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			reader := sdkmetric.NewManualReader()
			meter := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
			previous := otel.GetMeterProvider()
			otel.SetMeterProvider(meter)
			defer func() { otel.SetMeterProvider(previous); _ = meter.Shutdown(context.Background()) }()
			exporter := tracetest.NewInMemoryExporter()
			provider := sdktrace.NewTracerProvider(sdktrace.WithSyncer(exporter))
			defer provider.Shutdown(context.Background())
			handler := NewHandler(advancerFunc(func(context.Context, readcursor.Input) (readcursor.Result, error) {
				return readcursor.Result{}, tc.err
			}))
			request := newRequest(`{"message_id":"33333333-3333-4333-8333-333333333333"}`)
			ctx, span := provider.Tracer("qa").Start(request.Context(), "request")
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, request.WithContext(ctx))
			span.End()
			if recorder.Code != tc.status {
				t.Fatalf("status=%d, want %d", recorder.Code, tc.status)
			}
			spans := exporter.GetSpans()
			if len(spans) != 1 || spans[0].Status.Code != codes.Unset {
				t.Fatalf("unexpected span: %+v", spans)
			}
			found := false
			for _, event := range spans[0].Events {
				if event.Name == "app.channel.read_cursor.unavailable" {
					found = true
					if len(event.Attributes) != 0 {
						t.Fatal("unavailable event must not carry resource identifiers")
					}
				}
			}
			if found != tc.unavailable {
				t.Fatalf("unavailable event=%v", found)
			}
			var resource metricdata.ResourceMetrics
			if err := reader.Collect(context.Background(), &resource); err != nil {
				t.Fatal(err)
			}
			var count int64
			for _, scope := range resource.ScopeMetrics {
				for _, metric := range scope.Metrics {
					if metric.Name != "boohtacord.read_cursor.unavailable" {
						continue
					}
					sum, ok := metric.Data.(metricdata.Sum[int64])
					if !ok {
						t.Fatalf("unexpected metric type %T", metric.Data)
					}
					for _, point := range sum.DataPoints {
						if point.Attributes.Len() != 0 {
							t.Fatal("unavailable counter must have no resource identifiers")
						}
						count += point.Value
					}
				}
			}
			want := int64(0)
			if tc.unavailable {
				want = 1
			}
			if count != want {
				t.Fatalf("unavailable count=%d, want %d", count, want)
			}
		})
	}
}
