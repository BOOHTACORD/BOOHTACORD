package screenpreview

import (
	"context"
	"time"
)

func (service Service) Invalidate(ctx context.Context, principal Principal, leaseID, generationID string) error {
	if !validID(leaseID) || !validID(generationID) {
		return ErrInvalidInput
	}
	if _, err := service.authority.AuthorizeUploader(ctx, principal, leaseID); err != nil {
		return err
	}
	trackSID, err := service.store.Track(leaseID, generationID)
	if err != nil {
		return err
	}
	if err := service.store.Invalidate(leaseID, generationID); err != nil {
		return err
	}
	// Revocation has committed. The browser may abandon DELETE before
	// Egress leaves ENDING, but the server still owns the writer and its files.
	// Allow the four-second terminal check plus time for discovery.
	cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	stopErr := service.capturer.Stop(cleanup, leaseID, generationID, trackSID)
	if service.hints != nil {
		service.hints.Invalidated(cleanup, leaseID, generationID)
	}
	if stopErr != nil {
		return ErrUnavailable
	}
	return nil
}
