package sessionapi

import (
	"net/http"
	"strings"
)

func preserveNoStore(writer http.ResponseWriter) {
	for _, directive := range strings.Split(writer.Header().Get("Cache-Control"), ",") {
		if strings.EqualFold(strings.TrimSpace(directive), "no-store") {
			return
		}
	}
	writer.Header().Set("Cache-Control", "no-store")
}
