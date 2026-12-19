package screenpreviewlivekit

import (
	"context"
	"os"
	"path/filepath"

	"github.com/google/uuid"
	"github.com/livekit/protocol/livekit"
)

func (capture *Capturer) Stop(ctx context.Context, leaseID, generationID, trackSID string) error {
	if uuid.Validate(leaseID) != nil || uuid.Validate(generationID) != nil {
		return ErrUnavailable
	}
	capture.controlMu.RLock()
	defer capture.controlMu.RUnlock()
	unlockSession := capture.lockLease(leaseID)
	defer unlockSession()
	key := captureKey(leaseID, generationID)
	capture.mu.RLock()
	entry, known := capture.active[key]
	capture.mu.RUnlock()

	roomName := ""
	var service livekit.Egress
	var err error
	if known && entry.channelID != "" {
		roomName = "voice:" + entry.channelID
		service, err = capture.egressService(roomName)
	} else {
		// A restarted API can have a still-writing owned Egress job without an in-memory entry.
		service, err = capture.globalEgressService()
	}
	if err != nil {
		return err
	}
	items, err := capture.list(ctx, service, roomName)
	if err != nil {
		return err
	}
	directory := capture.directory(leaseID, generationID)
	for _, item := range items {
		request := item.GetParticipant()
		if request == nil || request.GetIdentity() != "voice-lease:"+leaseID ||
			(roomName != "" && item.GetRoomName() != roomName) ||
			!hasOutputPrefix(request.GetImageOutputs(), filepath.Join(directory, "frame")) {
			continue
		}
		if err := capture.stopEgressAndWait(ctx, service, item); err != nil {
			return err
		}
	}
	if err := os.RemoveAll(directory); err != nil {
		return ErrUnavailable
	}
	capture.mu.Lock()
	delete(capture.active, key)
	capture.mu.Unlock()
	return nil
}
