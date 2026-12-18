//go:build tracing_runtime

package webpush

import (
	"context"
	"crypto/x509"
	"fmt"
	sdk "github.com/SherClockHolmes/webpush-go"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
)

func pinnedFixtureSender(t *testing.T, server *httptest.Server, host string) Sender {
	t.Helper()
	gate, err := NewGate([]string{host}, resolverStub{[]netip.Addr{netip.MustParseAddr("8.8.8.8")}})
	if err != nil {
		t.Fatal(err)
	}
	private, public, err := sdk.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	sender, err := NewSender(gate, public, private, "mailto:operator@example.invalid")
	if err != nil {
		t.Fatal(err)
	}
	transport := sender.client.(*http.Client).Transport.(*safeTransport)
	transport.roots = x509.NewCertPool()
	transport.roots.AddCert(server.Certificate())
	transport.dial = func(ctx context.Context, network, address string) (net.Conn, error) {
		if address != "8.8.8.8:443" {
			t.Error("unvalidated dial target")
			return nil, ErrEndpoint
		}
		return (&net.Dialer{}).DialContext(ctx, network, server.Listener.Addr().String())
	}
	return sender
}

func assertWorkerExposition(t *testing.T, exposition, scenario string, attempts int) {
	t.Helper()
	checks := []string{
		fmt.Sprintf(`boohtacord_notification_results_total{reason="none",stage="attempt",transport="web_push"} %d`, attempts),
		`boohtacord_notification_processing_seconds_count{stage="eligible"} 1`,
	}
	terminal := map[string]string{
		"retry_then_accept":     `reason="none",stage="provider_accepted"`,
		"invalid_binding":       `reason="invalid_binding",stage="invalid_binding"`,
		"configuration_retry":   `reason="configuration_error",stage="retry"`,
		"provider_rejection":    `reason="provider_error",stage="permanent_failure"`,
		"ambiguous_written":     `reason="transport_unknown",stage="ambiguous"`,
		"transport_unavailable": `reason="configuration_error",stage="retry"`,
	}
	checks = append(checks, `boohtacord_notification_results_total{`+terminal[scenario]+`,transport="web_push"} 1`)
	if scenario == "retry_then_accept" {
		checks = append(checks, `boohtacord_notification_results_total{reason="provider_error",stage="retry",transport="web_push"} 1`, `boohtacord_notification_processing_seconds_count{stage="provider_accepted"} 1`)
	}
	for _, line := range checks {
		if !strings.Contains(exposition, line+"\n") {
			t.Fatal("expected actual notification metric absent", line)
		}
		t.Log("QA_NATIVE_METRIC", line)
	}
}
