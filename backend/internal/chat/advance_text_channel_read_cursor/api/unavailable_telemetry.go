package advancetextchannelreadcursorapi

import (
	"context"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/trace"
)

func newUnavailableRecorder() func(context.Context) {
	counter, _ := otel.Meter("boohtacord/text_read_cursor").Int64Counter("boohtacord.read_cursor.unavailable")
	return func(ctx context.Context) {
		counter.Add(ctx, 1)
		trace.SpanFromContext(ctx).AddEvent("app.channel.read_cursor.unavailable")
	}
}
