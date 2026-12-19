package screenpreviewlivekit

import (
	"context"
	"time"

	"github.com/livekit/protocol/livekit"
)

const (
	reconcileEgressStopTimeout  = 4 * time.Second
	reconcileEgressPollInterval = 250 * time.Millisecond
)

// reconcileEgressTerminal reports membership in the egress end-state set.
// The set is enumerated explicitly so no ordering or numeric value of the
// EgressStatus enum is ever assumed.
func reconcileEgressTerminal(status livekit.EgressStatus) bool {
	switch status {
	case livekit.EgressStatus_EGRESS_COMPLETE,
		livekit.EgressStatus_EGRESS_FAILED,
		livekit.EgressStatus_EGRESS_ABORTED,
		livekit.EgressStatus_EGRESS_LIMIT_REACHED:
		return true
	default:
		return false
	}
}

// stopEgressAndWait stops one egress job and only succeeds once the
// exact job reports a terminal status. StopEgress alone can leave the job in
// EGRESS_ENDING while LiveKit still writes a final capture, so generation
// directories must not be removed until the terminal state is confirmed.
// RPC failures, timeouts, and jobs that stay unconfirmed normalize to
// ErrUnavailable so cleanup remains pending.
func (capture *Capturer) stopEgressAndWait(ctx context.Context, service livekit.Egress, job *livekit.EgressInfo) error {
	egressID := job.GetEgressId()
	if egressID == "" {
		return ErrUnavailable
	}
	if reconcileEgressTerminal(job.GetStatus()) {
		return nil
	}
	stopCtx, cancel := context.WithTimeout(ctx, reconcileEgressStopTimeout)
	defer cancel()
	if job.GetStatus() != livekit.EgressStatus_EGRESS_ENDING {
		// A lost Stop response is not proof of failure or completion; read the exact job.
		response, err := service.StopEgress(stopCtx, &livekit.StopEgressRequest{EgressId: egressID})
		if err == nil && response != nil && response.GetEgressId() == egressID && reconcileEgressTerminal(response.GetStatus()) {
			return nil
		}
	}
	request := &livekit.ListEgressRequest{EgressId: egressID}
	ticker := time.NewTicker(reconcileEgressPollInterval)
	defer ticker.Stop()
	for {
		select {
		case <-stopCtx.Done():
			return ErrUnavailable
		case <-ticker.C:
			listed, err := service.ListEgress(stopCtx, request)
			if err != nil || listed == nil {
				return ErrUnavailable
			}
			for _, item := range listed.GetItems() {
				if item == nil || item.GetEgressId() != egressID {
					continue
				}
				if reconcileEgressTerminal(item.GetStatus()) {
					return nil
				}
			}
		}
	}
}
