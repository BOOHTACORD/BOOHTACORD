package collectordestination

import (
	"net/http"
	"net/url"
	"time"
	centralexport "voice-platform/backend/internal/observability/central_export"
)

func Configure(endpoint, authorization string, client *http.Client, central *centralexport.Runtime) (string, *http.Client, bool) {
	if central != nil {
		client = central.Transport()
		if endpoint == "" {
			endpoint = "http://boohtacord-local-export.invalid/v1/traces"
		}
	}
	if client == nil {
		client = &http.Client{Timeout: 3 * time.Second}
	}
	destination, err := url.Parse(endpoint)
	configured := err == nil && destination != nil && (destination.Scheme == "https" || destination.Scheme == "http") && destination.Host != "" && destination.User == nil && authorization != ""
	return endpoint, client, configured || central != nil
}
