package screenpreviewlivekit

import (
	"errors"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/uuid"
	"github.com/livekit/protocol/livekit"
	screenpreview "voice-platform/backend/internal/media/screen_preview"
)

func (capture *Capturer) output(leaseID, generationID string) (string, string) {
	directory := capture.directory(leaseID, generationID)
	return filepath.Join(directory, "frame"), directory
}

func (capture *Capturer) directory(leaseID, generationID string) string {
	return filepath.Join(capture.root, leaseID, generationID)
}

func (capture *Capturer) prepareDirectory(leaseID, generationID string) error {
	leaseDirectory := filepath.Join(capture.root, leaseID)
	directory := capture.directory(leaseID, generationID)
	if err := os.MkdirAll(directory, 0o777); err != nil {
		return ErrUnavailable
	}
	if err := ensureWorldWritableDirectory(leaseDirectory); err != nil {
		return ErrUnavailable
	}
	if err := ensureWorldWritableDirectory(directory); err != nil {
		return ErrUnavailable
	}
	return nil
}

func ensureWorldWritableDirectory(path string) error {
	return ensureWorldWritableDirectoryWith(path, os.Chmod)
}

func ensureWorldWritableDirectoryWith(path string, chmod func(string, os.FileMode) error) error {
	info, err := os.Stat(path)
	if err != nil || !info.IsDir() {
		return ErrUnavailable
	}
	if info.Mode().Perm()&0o007 == 0o007 {
		return nil
	}
	return chmod(path, 0o777)
}

func (capture *Capturer) generationFromPrefix(leaseID, prefix string) string {
	leaseRoot := filepath.Join(capture.root, leaseID)
	relative, err := filepath.Rel(leaseRoot, prefix)
	if err != nil || filepath.IsAbs(relative) {
		return ""
	}
	parts := strings.Split(filepath.Clean(relative), string(filepath.Separator))
	if len(parts) != 2 || parts[1] != "frame" || uuid.Validate(parts[0]) != nil {
		return ""
	}
	return parts[0]
}

func (capture *Capturer) cleanStaleDirectories(wanted map[string]screenpreview.ActiveGeneration) error {
	leases, err := os.ReadDir(capture.root)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	for _, leaseDirectory := range leases {
		if !leaseDirectory.IsDir() || leaseDirectory.Type()&os.ModeSymlink != 0 || uuid.Validate(leaseDirectory.Name()) != nil {
			continue
		}
		path := filepath.Join(capture.root, leaseDirectory.Name())
		generations, err := os.ReadDir(path)
		if err != nil {
			return err
		}
		for _, generationDirectory := range generations {
			if !generationDirectory.IsDir() || generationDirectory.Type()&os.ModeSymlink != 0 || uuid.Validate(generationDirectory.Name()) != nil {
				continue
			}
			if _, keep := wanted[captureKey(leaseDirectory.Name(), generationDirectory.Name())]; !keep {
				if err := os.RemoveAll(filepath.Join(path, generationDirectory.Name())); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

func managedPreviewRequest(request *livekit.ParticipantEgressRequest, root string) bool {
	if request == nil || !strings.HasPrefix(request.GetIdentity(), "voice-lease:") || len(request.GetImageOutputs()) == 0 {
		return false
	}
	for _, output := range request.GetImageOutputs() {
		if output == nil || output.GetFilenamePrefix() == "" {
			continue
		}
		relative, err := filepath.Rel(root, output.GetFilenamePrefix())
		if err == nil && relative != "." && !filepath.IsAbs(relative) && relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
			return true
		}
	}
	return false
}

func hasOutputPrefix(outputs []*livekit.ImageOutput, prefix string) bool {
	for _, output := range outputs {
		if output != nil && filepath.Clean(output.GetFilenamePrefix()) == filepath.Clean(prefix) {
			return true
		}
	}
	return false
}

func captureKey(leaseID, generationID string) string { return leaseID + "/" + generationID }
