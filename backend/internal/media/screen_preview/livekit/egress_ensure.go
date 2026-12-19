package screenpreviewlivekit

import (
	"context"
	"os"
	"time"

	"github.com/google/uuid"
	"github.com/livekit/protocol/livekit"
	screenpreview "voice-platform/backend/internal/media/screen_preview"
)

func (capture *Capturer) Ensure(ctx context.Context, channelID, leaseID, generationID, trackSID string) error {
	if uuid.Validate(channelID) != nil || uuid.Validate(leaseID) != nil || uuid.Validate(generationID) != nil || trackSID == "" {
		return ErrUnavailable
	}
	capture.controlMu.RLock()
	defer capture.controlMu.RUnlock()
	unlockSession := capture.lockLease(leaseID)
	defer unlockSession()
	key := captureKey(leaseID, generationID)
	capture.mu.RLock()
	previous, known := capture.active[key]
	capture.mu.RUnlock()
	if known && previous.channelID == channelID && previous.trackSID == trackSID && capture.isFresh(previous, time.Now()) {
		return nil
	}
	stale := known && !capture.isFresh(previous, time.Now())
	roomName := "voice:" + channelID
	identity := "voice-lease:" + leaseID
	prefix, directory := capture.output(leaseID, generationID)
	if err := capture.prepareDirectory(leaseID, generationID); err != nil {
		return err
	}
	service, err := capture.egressService(roomName)
	if err != nil {
		return err
	}
	items, err := capture.list(ctx, service, roomName)
	if err != nil {
		return err
	}
	var existing *livekit.EgressInfo
	for _, item := range items {
		request := item.GetParticipant()
		if request == nil || request.GetIdentity() != identity || !managedPreviewRequest(request, capture.root) {
			continue
		}
		if item.GetRoomName() == roomName && request.GetScreenShare() && hasOutputPrefix(request.GetImageOutputs(), prefix) && item.GetEgressId() != "" {
			if (stale && item.GetEgressId() == previous.egressID) || item.GetStatus() == livekit.EgressStatus_EGRESS_ENDING {
				if err := capture.stopEgressAndWait(ctx, service, item); err != nil {
					return err
				}
				stale = true
				continue
			}
			existing = item
			continue
		}
		if err := capture.stopEgressAndWait(ctx, service, item); err != nil {
			return err
		}
	}
	if existing != nil {
		capture.mu.Lock()
		capture.active[key] = captureEntry{session: screenpreview.CaptureSession{LeaseID: leaseID, GenerationID: generationID}, channelID: channelID, trackSID: trackSID, egressID: existing.GetEgressId(), startedAt: time.Now()}
		capture.mu.Unlock()
		return nil
	}
	if stale {
		if err := os.RemoveAll(directory); err != nil {
			return ErrUnavailable
		}
		if err := capture.prepareDirectory(leaseID, generationID); err != nil {
			return err
		}
	}
	capture.mu.Lock()
	capture.active[key] = captureEntry{
		session:   screenpreview.CaptureSession{LeaseID: leaseID, GenerationID: generationID},
		channelID: channelID, trackSID: trackSID,
	}
	capture.mu.Unlock()
	request := &livekit.ParticipantEgressRequest{
		RoomName:    roomName,
		Identity:    identity,
		ScreenShare: true,
		ImageOutputs: []*livekit.ImageOutput{{
			CaptureInterval: uint32(screenpreview.CaptureInterval.Seconds()),
			Width:           screenpreview.MaxPreviewWidth,
			FilenamePrefix:  prefix,
			FilenameSuffix:  livekit.ImageFileSuffix_IMAGE_SUFFIX_NONE_OVERWRITE,
			ImageCodec:      livekit.ImageCodec_IC_JPEG,
			DisableManifest: true,
		}},
	}
	info, err := service.StartParticipantEgress(ctx, request)
	if err != nil || info == nil || info.GetEgressId() == "" {
		// The request may have started Egress even if the response was lost.
		// Keep the directory and owned intent for a terminally verified Stop or Reconcile.
		return ErrUnavailable
	}
	capture.mu.Lock()
	capture.active[key] = captureEntry{session: screenpreview.CaptureSession{LeaseID: leaseID, GenerationID: generationID}, channelID: channelID, trackSID: trackSID, egressID: info.GetEgressId(), startedAt: time.Now()}
	capture.mu.Unlock()
	return nil
}
