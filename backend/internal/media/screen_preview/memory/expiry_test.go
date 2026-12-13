package memory

import (
	"runtime"
	"strings"
	"testing"
	"time"
)

func TestStartedExpiryCallbackDoesNotRemoveRenewedPreview(t *testing.T) {
	store := newStore(time.Now, time.Hour, 0, 1)
	defer store.Close()
	if _, err := store.Begin("lease", "channel", "track"); err != nil {
		t.Fatal(err)
	}
	func() {
		store.mu.Lock()
		defer store.mu.Unlock()
		current := store.entries["lease"]
		store.ttl = 0
		store.expireAfter("lease", current)
		stack := make([]byte, 65536)
		deadline := time.Now().Add(2 * time.Second)
		for {
			// Hold the mutex until expiry has started, then renew before it can delete.
			n := runtime.Stack(stack, true)
			if strings.Contains(string(stack[:n]), "(*Store).expireAfter.func1") {
				break
			}
			if time.Now().After(deadline) {
				t.Fatal("test setup: no started expiry callback while the store mutex was held")
			}
			time.Sleep(time.Millisecond)
		}
		store.ttl = time.Hour
		store.expireAfter("lease", current)
	}()
	deadline := time.Now().Add(250 * time.Millisecond)
	for time.Now().Before(deadline) {
		if _, _, _, found := store.Current("lease"); !found {
			t.Fatal("old expiry callback removed the entry after renewal")
		}
		time.Sleep(time.Millisecond)
	}
}
