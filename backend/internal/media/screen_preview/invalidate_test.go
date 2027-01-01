package screenpreview

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

type disconnectOnStop struct {
	captureStub
	disconnect context.CancelFunc
	failure    error
	stopped    context.Context
}

func (c *disconnectOnStop) Stop(ctx context.Context, _, _, _ string) error {
	c.stopped = ctx
	// Reproduce the Web uploader abandoning DELETE before Egress confirms its last write.
	c.disconnect()
	if err := ctx.Err(); err != nil {
		return err
	}
	return c.failure
}

func TestInvalidateFinishesCommittedCleanupAfterDisconnect(t *testing.T) {
	for _, tc := range []struct {
		name          string
		failure, want error
	}{
		{"terminal confirmed", nil, nil},
		{"egress unavailable", errors.New("stop could not be confirmed"), ErrUnavailable},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request, cancel := context.WithCancel(t.Context())
			defer cancel()
			capture := &disconnectOnStop{disconnect: cancel, failure: tc.failure}
			store, hints := &testStore{}, &hintsStub{}
			service, err := New(testAuthority{owner: true, channel: uuid.NewString()},
				&testPublication{track: "screen-track"}, store, capture, hints)
			if err != nil {
				t.Fatal(err)
			}
			lease := uuid.NewString()
			gen, err := service.Begin(request, Principal{}, lease)
			if err != nil {
				t.Fatal(err)
			}
			before := time.Now()
			err = service.Invalidate(request, Principal{}, lease, gen.GenerationID)
			if !errors.Is(err, tc.want) {
				t.Fatalf("invalidate: got %v, want %v", err, tc.want)
			}
			if store.generation != "" || hints.invalidated != 1 || request.Err() == nil {
				t.Fatal("expected invalidation, notification and client disconnect")
			}
			deadline, ok := capture.stopped.Deadline()
			if !ok || deadline.Before(before) || time.Until(deadline) > 5*time.Second {
				t.Fatal("cleanup must have an independent, finite deadline")
			}
			if capture.stopped.Err() == nil {
				t.Fatal("cleanup context was not released")
			}
		})
	}
}

func TestInvalidateDoesNotStopUnauthorizedOrNewerGeneration(t *testing.T) {
	for _, denied := range []bool{false, true} {
		store, capture, hints := &testStore{}, &captureStub{}, &hintsStub{}
		service, err := New(testAuthority{owner: true, channel: uuid.NewString()},
			&testPublication{track: "screen-track"}, store, capture, hints)
		if err != nil {
			t.Fatal(err)
		}
		lease := uuid.NewString()
		current, err := service.Begin(t.Context(), Principal{}, lease)
		if err != nil {
			t.Fatal(err)
		}
		requested, want := uuid.NewString(), ErrStaleGeneration
		if denied {
			service.authority = testAuthority{}
			requested, want = current.GenerationID, ErrDenied
		}
		err = service.Invalidate(t.Context(), Principal{}, lease, requested)
		if !errors.Is(err, want) || capture.stops != 0 || hints.invalidated != 0 || store.generation != current.GenerationID {
			t.Fatalf("uncommitted invalidation: denied=%v error=%v stops=%d hints=%d", denied, err, capture.stops, hints.invalidated)
		}
	}
}
