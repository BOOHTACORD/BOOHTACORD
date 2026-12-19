package screenpreviewlivekit

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"path/filepath"
	"testing"

	"github.com/google/uuid"
	screenpreview "voice-platform/backend/internal/media/screen_preview"
)

func TestLatestReadsOnlyBoundedJPEGsFromTheGenerationDirectory(t *testing.T) {
	leaseID, generationID := uuid.NewString(), uuid.NewString()
	root := t.TempDir()
	capture, err := NewCapturer(Config{URL: "http://127.0.0.1:1", APIKey: "api-key", APISecret: "api-secret", PreviewRoot: root})
	if err != nil {
		t.Fatal(err)
	}
	if err := capture.prepareDirectory(leaseID, generationID); err != nil {
		t.Fatal(err)
	}
	capture.active[captureKey(leaseID, generationID)] = captureEntry{
		session: screenpreview.CaptureSession{LeaseID: leaseID, GenerationID: generationID},
	}
	path := filepath.Join(capture.directory(leaseID, generationID), "frame.jpeg")
	if err := os.WriteFile(path, egressTestJPEG(t), 0o600); err != nil {
		t.Fatal(err)
	}
	frame, err := capture.Latest(context.Background(), leaseID, generationID)
	if err != nil || frame.Fingerprint == "" || screenpreview.ValidateJPEG(frame.JPEG) != nil {
		t.Fatalf("frame=%+v err=%v", frame, err)
	}
}

func egressTestJPEG(t *testing.T) []byte {
	t.Helper()
	frame := image.NewRGBA(image.Rect(0, 0, 4, 4))
	frame.Set(0, 0, color.RGBA{B: 255, A: 255})
	var encoded bytes.Buffer
	if err := jpeg.Encode(&encoded, frame, &jpeg.Options{Quality: 60}); err != nil {
		t.Fatal(err)
	}
	return encoded.Bytes()
}
