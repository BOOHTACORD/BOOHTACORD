package clientupdates

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	httpmetrics "voice-platform/backend/internal/observability/http_metrics"
)

func TestIdenticalCatalogRecoveryRestoresObserverState(t *testing.T) {
	path := filepath.Join(t.TempDir(), "catalog.json")
	write := func(content string) {
		t.Helper()
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write(validCatalog)
	recorder := httpmetrics.New()
	store := NewStore(path, nil, recorder)
	scrape := func(wants ...string) {
		t.Helper()
		response := httptest.NewRecorder()
		recorder.Handler().ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/metrics", nil))
		if response.Code != http.StatusOK {
			t.Fatalf("private metric scrape returned %d", response.Code)
		}
		for _, want := range wants {
			if !strings.Contains(response.Body.String(), want+"\n") {
				t.Errorf("missing metric %s", want)
			}
		}
	}
	if err := store.Reload(); err != nil {
		t.Fatal(err)
	}
	scrape("voice_platform_client_release_catalog_valid 1",
		"voice_platform_client_release_catalog_revision 7",
		`voice_platform_client_release_catalog_reload_total{result="success"} 1`)
	selector := Selector{Platform: "web", Distribution: "browser", Channel: "stable", Arch: "any"}
	before, ok := store.Policy(selector)
	if !ok {
		t.Fatal("initial accepted catalogue policy unavailable")
	}
	write(`{"broken":true}`)
	if err := store.Reload(); err == nil {
		t.Fatal("invalid catalogue reload accepted")
	}
	scrape("voice_platform_client_release_catalog_valid 0",
		"voice_platform_client_release_catalog_revision 7",
		`voice_platform_client_release_catalog_reload_total{result="failure"} 1`)
	if current, ok := store.Policy(selector); !ok || !reflect.DeepEqual(before, current) {
		t.Fatal("invalid bytes changed the retained policy")
	}

	write(validCatalog)
	if err := store.Reload(); err != nil {
		t.Fatal(err)
	}
	scrape("voice_platform_client_release_catalog_valid 1",
		"voice_platform_client_release_catalog_revision 7",
		`voice_platform_client_release_catalog_reload_total{result="success"} 2`,
		`voice_platform_client_release_catalog_reload_total{result="failure"} 1`)
	if current, ok := store.Policy(selector); !ok || !reflect.DeepEqual(before, current) {
		t.Fatal("identical accepted bytes changed the retained policy")
	}
}
