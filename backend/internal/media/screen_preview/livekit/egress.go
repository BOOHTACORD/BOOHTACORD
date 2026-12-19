package screenpreviewlivekit

import (
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"time"

	screenpreview "voice-platform/backend/internal/media/screen_preview"
)

const (
	egressHTTPTimeout = 8 * time.Second
	maxCaptureFile    = 5 * 1024 * 1024
	staleCaptureAfter = 75 * time.Second
)

var errNoCaptureFile = screenpreview.ErrNoUpdate

type captureEntry struct {
	session     screenpreview.CaptureSession
	channelID   string
	trackSID    string
	egressID    string
	fingerprint string
	startedAt   time.Time
	lastFrameAt time.Time
}

type sessionLock struct {
	mu   sync.Mutex
	refs int
}

type Capturer struct {
	config      Config
	root        string
	controlMu   sync.RWMutex
	mu          sync.RWMutex
	lockMu      sync.Mutex
	sessionLock map[string]*sessionLock
	active      map[string]captureEntry
}

func NewCapturer(config Config) (*Capturer, error) {
	endpoint, err := url.ParseRequestURI(config.URL)
	if err != nil || endpoint.Host == "" || (endpoint.Scheme != "http" && endpoint.Scheme != "https") || config.APIKey == "" || config.APISecret == "" {
		return nil, ErrUnavailable
	}
	root, err := filepath.Abs(config.PreviewRoot)
	if err != nil || config.PreviewRoot == "" {
		return nil, ErrUnavailable
	}
	if err := os.MkdirAll(root, 0o777); err != nil {
		return nil, ErrUnavailable
	}
	if err := ensureWorldWritableDirectory(root); err != nil {
		return nil, ErrUnavailable
	}
	return &Capturer{
		config: config, root: root,
		sessionLock: make(map[string]*sessionLock),
		active:      make(map[string]captureEntry),
	}, nil
}

func (capture *Capturer) isFresh(entry captureEntry, now time.Time) bool {
	lastActivity := entry.lastFrameAt
	if lastActivity.IsZero() {
		lastActivity = entry.startedAt
	}
	return !lastActivity.IsZero() && now.Sub(lastActivity) < staleCaptureAfter
}

func (capture *Capturer) Active() []screenpreview.CaptureSession {
	capture.mu.RLock()
	defer capture.mu.RUnlock()
	active := make([]screenpreview.CaptureSession, 0, len(capture.active))
	for _, entry := range capture.active {
		active = append(active, entry.session)
	}
	return active
}

func (capture *Capturer) lockLease(leaseID string) func() {
	capture.lockMu.Lock()
	lock := capture.sessionLock[leaseID]
	if lock == nil {
		lock = &sessionLock{}
		capture.sessionLock[leaseID] = lock
	}
	lock.refs++
	capture.lockMu.Unlock()

	lock.mu.Lock()
	return func() {
		lock.mu.Unlock()
		capture.lockMu.Lock()
		lock.refs--
		if lock.refs == 0 {
			delete(capture.sessionLock, leaseID)
		}
		capture.lockMu.Unlock()
	}
}
