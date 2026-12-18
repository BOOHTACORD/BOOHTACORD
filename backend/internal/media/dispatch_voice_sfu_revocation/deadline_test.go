package dispatchvoicesfurevocation

import (
	"context"
	"errors"
	"testing"

	"go.opentelemetry.io/otel"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	removelivekitparticipant "voice-platform/backend/internal/media/remove_livekit_participant"
)

func TestDispatchPersistsRetryAndReleasesUnattemptedClaimsAfterDeadline(t *testing.T) {
	first, second := testItem, testItem
	second.LeaseID = "44444444-4444-4444-8444-444444444444"
	store := &deadlineStore{items: []Item{first, second}}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service := New(store, removerFunc(func(context.Context, string, string) error {
		cancel()
		return removelivekitparticipant.ErrRoomServiceUnavailable
	}))
	result, err := service.Dispatch(ctx, 2)
	if !errors.Is(err, context.Canceled) || result.Pending != 1 || result.Confirmed != 0 ||
		len(store.retried) != 1 || store.retried[0] != first.LeaseID ||
		len(store.released) != 1 || store.released[0].LeaseID != second.LeaseID {
		t.Fatalf("result=%+v error=%v retried=%d released=%d", result, err, len(store.retried), len(store.released))
	}
}

func TestWorkerDoesNotClaimRetrySucceededWhenPersistenceFails(t *testing.T) {
	recorder := tracetest.NewSpanRecorder()
	provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
	previous := otel.GetTracerProvider()
	otel.SetTracerProvider(provider)
	t.Cleanup(func() {
		otel.SetTracerProvider(previous)
		_ = provider.Shutdown(context.Background())
	})
	dependency := errors.New("fixture persistence unavailable")
	store := &deadlineStore{items: []Item{testItem}, retryError: dependency}
	result, err := New(store, removerFunc(func(context.Context, string, string) error {
		return removelivekitparticipant.ErrRoomServiceUnavailable
	})).Dispatch(context.Background(), 1)
	if !errors.Is(err, dependency) || result.Pending != 0 {
		t.Fatalf("result=%+v error=%v", result, err)
	}
	attrs := map[string]string{}
	for _, attribute := range recorder.Ended()[0].Attributes() {
		attrs[string(attribute.Key)] = attribute.Value.AsString()
	}
	if attrs["app.worker.result"] != "retry_persist_failed" {
		t.Fatalf("worker result=%q", attrs["app.worker.result"])
	}
}

type deadlineStore struct {
	items      []Item
	retried    []string
	released   []Item
	retryError error
}

func (store *deadlineStore) Claim(context.Context, int) ([]Item, error) { return store.items, nil }
func (store *deadlineStore) Confirm(ctx context.Context, _ Item) error  { return ctx.Err() }
func (store *deadlineStore) Retry(ctx context.Context, item Item, _ string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if store.retryError != nil {
		return store.retryError
	}
	store.retried = append(store.retried, item.LeaseID)
	return nil
}
func (store *deadlineStore) ReleaseUnattempted(ctx context.Context, items []Item) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	store.released = append(store.released, items...)
	return nil
}
