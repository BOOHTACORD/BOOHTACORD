package screenpreview

import (
	"context"
	"errors"
	"time"
)

func (service Service) PollCaptures(ctx context.Context) error {
	var failures []error
	for _, active := range service.store.Active() {
		started := time.Now()
		outcome, err := service.pollCapture(ctx, active)
		service.metrics.record(ctx, started, outcome)
		if err != nil {
			failures = append(failures, err)
		}
	}
	return errors.Join(failures...)
}

func (service Service) pollCapture(ctx context.Context, active ActiveGeneration) (string, error) {
	frame, err := service.capturer.Latest(ctx, active.LeaseID, active.GenerationID)
	if errors.Is(err, ErrNoUpdate) {
		return "no_update", nil
	}
	if err != nil {
		return "capture_unavailable", ErrUnavailable
	}
	jpeg, err := NormalizeJPEG(frame.JPEG)
	if err != nil {
		return "invalid_frame", nil
	}
	revision, changed, err := service.store.Capture(active.LeaseID, active.GenerationID, frame.Fingerprint, jpeg)
	if errors.Is(err, ErrStaleGeneration) {
		return "superseded", nil
	}
	if err != nil {
		return "store_unavailable", ErrUnavailable
	}
	if !changed {
		return "unchanged", nil
	}
	if service.hints != nil {
		service.hints.Updated(ctx, active.LeaseID, active.GenerationID, revision)
	}
	return "published", nil
}
