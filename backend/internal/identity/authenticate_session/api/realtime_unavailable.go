package sessionapi

import (
	"encoding/json"
	"net/http"
	"voice-platform/backend/internal/security/request_id"
)

// An unavailable session store is retryable before upgrade; it must not
// masquerade as revoked credentials or become an empty successful roster.
func writeRealtimeUnavailable(writer http.ResponseWriter, request *http.Request) bool {
	if request.URL.Path != "/api/v1/realtime" {
		return false
	}
	writer.Header().Set("Cache-Control", "no-store")
	writer.Header().Set("Retry-After", "1")
	writer.Header().Set("Content-Type", "application/json; charset=utf-8")
	writer.WriteHeader(http.StatusServiceUnavailable)
	_ = json.NewEncoder(writer).Encode(map[string]any{"error": map[string]string{
		"code": "REALTIME_UNAVAILABLE", "message": "Realtime временно недоступен",
		"request_id": requestid.From(request.Context()),
	}})
	return true
}
