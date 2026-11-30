package collectordestination

import (
	"testing"
	"time"
)

func TestConfigurePreservesCollectorAdmission(t *testing.T) {
	for _, tc := range []struct {
		endpoint, authorization string
		configured              bool
	}{
		{"https://collector.example/v1/traces", "secret", true},
		{"http://127.0.0.1:4318/v1/traces", "secret", true},
		{"https://user:password@collector.example/v1/traces", "secret", false},
		{"https://collector.example/v1/traces", "", false},
		{"ftp://collector.example/v1/traces", "secret", false},
	} {
		_, client, ok := Configure(tc.endpoint, tc.authorization, nil, nil)
		if ok != tc.configured || client == nil || client.Timeout != 3*time.Second {
			t.Fatalf("unexpected destination configuration: %v", tc.endpoint)
		}
	}
}
