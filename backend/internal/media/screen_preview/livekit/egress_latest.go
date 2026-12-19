package screenpreviewlivekit

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
	screenpreview "voice-platform/backend/internal/media/screen_preview"
)

func (capture *Capturer) Latest(ctx context.Context, leaseID, generationID string) (screenpreview.CaptureFrame, error) {
	if uuid.Validate(leaseID) != nil || uuid.Validate(generationID) != nil {
		return screenpreview.CaptureFrame{}, ErrUnavailable
	}
	capture.controlMu.RLock()
	defer capture.controlMu.RUnlock()
	unlockSession := capture.lockLease(leaseID)
	defer unlockSession()
	key := captureKey(leaseID, generationID)
	capture.mu.RLock()
	entry, found := capture.active[key]
	capture.mu.RUnlock()
	if !found {
		return screenpreview.CaptureFrame{}, errNoCaptureFile
	}
	directory := capture.directory(leaseID, generationID)
	items, err := os.ReadDir(directory)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return screenpreview.CaptureFrame{}, errNoCaptureFile
		}
		return screenpreview.CaptureFrame{}, ErrUnavailable
	}
	var newest os.DirEntry
	var newestInfo os.FileInfo
	for _, item := range items {
		if item.Type()&os.ModeSymlink != 0 || item.IsDir() || !strings.HasPrefix(item.Name(), "frame") {
			continue
		}
		extension := strings.ToLower(filepath.Ext(item.Name()))
		if extension != ".jpeg" && extension != ".jpg" {
			continue
		}
		info, err := item.Info()
		if err != nil || !info.Mode().IsRegular() || info.Size() < 1 || info.Size() > maxCaptureFile {
			continue
		}
		if newestInfo == nil || info.ModTime().After(newestInfo.ModTime()) {
			newest, newestInfo = item, info
		}
	}
	if newest == nil {
		return screenpreview.CaptureFrame{}, errNoCaptureFile
	}
	fingerprint := fmt.Sprintf("%s:%d:%d", newest.Name(), newestInfo.Size(), newestInfo.ModTime().UnixNano())
	if fingerprint == entry.fingerprint {
		return screenpreview.CaptureFrame{}, errNoCaptureFile
	}
	path := filepath.Join(directory, newest.Name())
	body, err := os.ReadFile(path)
	if err != nil || int64(len(body)) != newestInfo.Size() {
		return screenpreview.CaptureFrame{}, errNoCaptureFile
	}
	if info, err := os.Stat(path); err != nil || info.ModTime() != newestInfo.ModTime() || info.Size() != newestInfo.Size() {
		return screenpreview.CaptureFrame{}, errNoCaptureFile
	}
	entry.fingerprint = fingerprint
	entry.lastFrameAt = time.Now()
	capture.mu.Lock()
	capture.active[key] = entry
	capture.mu.Unlock()
	return screenpreview.CaptureFrame{Fingerprint: fingerprint, JPEG: body}, nil
}
