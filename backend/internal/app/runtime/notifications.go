package app

import (
	"context"
	"log/slog"

	"github.com/jackc/pgx/v5/pgxpool"
	"go.opentelemetry.io/otel"
	"voice-platform/backend/internal/app/lifecycle"
	notificationroutes "voice-platform/backend/internal/app/notification_routes"
	runtimeconfig "voice-platform/backend/internal/config/runtime"
	notificationmetrics "voice-platform/backend/internal/notifications/observe_delivery"
	httpmetrics "voice-platform/backend/internal/observability/http_metrics"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
)

func startNotifications(ctx context.Context, database *pgxpool.Pool, config runtimeconfig.Config, events *eventhub.Hub, metrics *httpmetrics.Recorder, resources *lifecycle.Stack) error {
	telemetry := notificationmetrics.NewRuntime()
	collector := notificationmetrics.NewCollector(database)
	if err := metrics.RegisterCollector(collector); err != nil {
		return err
	}
	if err := metrics.RegisterCollector(telemetry); err != nil {
		return err
	}
	meter := otel.Meter("boohtacord/notifications")
	if registration, err := collector.RegisterExport(meter); err != nil {
		slog.Warn("notification snapshot export unavailable; native observation remains available")
	} else {
		resources.Add(func(context.Context) error { return registration.Unregister() })
	}
	if err := telemetry.RegisterExport(meter); err != nil {
		slog.Warn("notification worker metrics export unavailable; native observation remains available")
	}
	stop, err := notificationroutes.StartDelivery(ctx, database, config, events, telemetry)
	if err != nil {
		return err
	}
	resources.Add(stop)
	return nil
}
