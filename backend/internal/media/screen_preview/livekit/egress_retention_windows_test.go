package screenpreviewlivekit

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/uuid"
	screenpreview "voice-platform/backend/internal/media/screen_preview"
)

func retentionTestCapture(t *testing.T) *Capturer {
	t.Helper()
	transport := roundTripFunc(func(request *http.Request) (*http.Response, error) {
		if request.URL.Path != "/twirp/livekit.Egress/ListEgress" {
			t.Errorf("unexpected Egress method: %s", request.URL.Path)
		}
		return &http.Response{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(`{"items":[]}`)), Request: request}, nil
	})
	capture, err := NewCapturer(Config{URL: "http://livekit.test", APIKey: "api-key", APISecret: "api-secret", PreviewRoot: t.TempDir(), HTTPTransport: transport})
	if err != nil {
		t.Fatal(err)
	}
	return capture
}

func retentionTestFile(t *testing.T, path string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, egressTestJPEG(t), 0600); err != nil {
		t.Fatal(err)
	}
}

func TestStopRetainsCleanupOwnershipAfterDirectoryRemovalFails(t *testing.T) {
	capture := retentionTestCapture(t)
	lease, generation := uuid.NewString(), uuid.NewString()
	path := filepath.Join(capture.directory(lease, generation), "frame.jpg")
	retentionTestFile(t, path)
	fd, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer fd.Close()
	capture.active[captureKey(lease, generation)] = captureEntry{
		session:   screenpreview.CaptureSession{LeaseID: lease, GenerationID: generation},
		channelID: uuid.NewString(),
	}
	if err := capture.Stop(context.Background(), lease, generation, "track"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("fixture expected transient removal error, got %v", err)
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatalf("fixture JPEG after removal error: %v", err)
	}
	if len(capture.Active()) != 1 {
		t.Fatal("failed directory cleanup dropped ownership before worker could retry")
	}
	if err := fd.Close(); err != nil {
		t.Fatal(err)
	}
	if err := capture.Stop(context.Background(), lease, generation, "track"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Dir(path)); !errors.Is(err, os.ErrNotExist) || len(capture.Active()) != 0 {
		t.Fatalf("retired generation still retained: stat=%v active=%d", err, len(capture.Active()))
	}
}
