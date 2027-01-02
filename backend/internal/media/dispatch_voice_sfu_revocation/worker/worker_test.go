package worker

import (
	"context"
	"testing"
	"testing/synctest"
	"time"

	dispatch "voice-platform/backend/internal/media/dispatch_voice_sfu_revocation"
)

type revocationProbe struct {
	polls     int
	waiting   bool
	confirmed int
}

func (p *revocationProbe) Dispatch(ctx context.Context, limit int) (dispatch.Result, error) {
	p.polls++
	if !p.waiting {
		return dispatch.Result{}, nil
	}
	p.waiting = false
	return dispatch.Result{Confirmed: 1}, nil
}

func (p *revocationProbe) ObserveVoiceSFURevocation(confirmed, pending int, failed bool) {
	p.confirmed += confirmed
}

func TestFreshRevocationAfterIdlePoll(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		probe := &revocationProbe{}
		worker := Start(t.Context(), probe, probe)
		defer worker.Stop(context.Background())
		synctest.Wait()
		if probe.polls != 1 {
			t.Fatalf("startup polls = %d, want 1", probe.polls)
		}

		// The participant's application socket is gone. Only the SFU worker
		// can terminate the active media session after the lease is revoked.
		probe.waiting = true
		time.Sleep(time.Second)
		synctest.Wait()
		if probe.confirmed != 1 {
			t.Fatalf("fresh revocation still pending after one second (%d polls)", probe.polls)
		}
		if probe.polls != 2 {
			t.Fatalf("polls including startup = %d, want 2", probe.polls)
		}
	})
}
