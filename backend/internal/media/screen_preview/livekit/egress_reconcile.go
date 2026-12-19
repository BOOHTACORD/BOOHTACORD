package screenpreviewlivekit

import (
	"context"
	"strings"

	"github.com/google/uuid"
	screenpreview "voice-platform/backend/internal/media/screen_preview"
)

func (capture *Capturer) Reconcile(ctx context.Context, active []screenpreview.ActiveGeneration) error {
	capture.controlMu.Lock()
	defer capture.controlMu.Unlock()

	capture.mu.Lock()
	wanted := make(map[string]screenpreview.ActiveGeneration, len(active))
	for _, generation := range active {
		wanted[captureKey(generation.LeaseID, generation.GenerationID)] = generation
	}
	capture.mu.Unlock()
	service, err := capture.globalEgressService()
	if err != nil {
		return err
	}
	items, err := capture.list(ctx, service, "")
	if err != nil {
		return err
	}
	seen := make(map[string]struct{}, len(wanted))
	for _, item := range items {
		request := item.GetParticipant()
		if request == nil || !managedPreviewRequest(request, capture.root) {
			continue
		}
		leaseID := strings.TrimPrefix(request.GetIdentity(), "voice-lease:")
		if uuid.Validate(leaseID) != nil {
			if err := capture.stopEgressAndWait(ctx, service, item); err != nil {
				return err
			}
			continue
		}
		var generationID string
		for _, output := range request.GetImageOutputs() {
			if output != nil {
				generationID = capture.generationFromPrefix(leaseID, output.GetFilenamePrefix())
				if generationID != "" {
					break
				}
			}
		}
		key := captureKey(leaseID, generationID)
		expected, keep := wanted[key]
		if _, duplicate := seen[key]; duplicate {
			if err := capture.stopEgressAndWait(ctx, service, item); err != nil {
				return err
			}
			continue
		}
		if !keep || !request.GetScreenShare() || expected.ChannelID == "" || item.GetRoomName() != "voice:"+expected.ChannelID {
			if err := capture.stopEgressAndWait(ctx, service, item); err != nil {
				return err
			}
			capture.mu.Lock()
			delete(capture.active, key)
			capture.mu.Unlock()
			continue
		}
		capture.mu.Lock()
		capture.active[key] = captureEntry{
			session:   screenpreview.CaptureSession{LeaseID: leaseID, GenerationID: generationID},
			channelID: expected.ChannelID, trackSID: expected.TrackSID, egressID: item.GetEgressId(),
		}
		capture.mu.Unlock()
		seen[key] = struct{}{}
	}
	capture.mu.Lock()
	for key := range capture.active {
		if _, keep := wanted[key]; !keep {
			delete(capture.active, key)
		}
	}
	capture.mu.Unlock()
	if err := capture.cleanStaleDirectories(wanted); err != nil {
		return ErrUnavailable
	}
	return nil
}
