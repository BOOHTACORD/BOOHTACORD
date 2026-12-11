//go:build tracing_runtime

package kickvoiceparticipantpostgres

import (
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"strings"
	"testing"
)

const (
	wgWorkerTrace = "0a1b2c3d4e5f60718293a4b5c6d7e8f9"
	wgWorkerSpan  = "0011223344556677"
	wgAdminTrace  = "aabbccddeeff00112233445566778899"
	wgAdminSpan   = "9988776655443322"
	wgWrongTrace  = "11223344556677889900aabbccddeeff"
	wgWrongSpan   = "ffeeddccbbaa9988"
	wgAttemptName = "voice.sfu_revocation.attempt"
	wgRevokeName  = "admin.revoke"
)

func wgB64(id string) string {
	b, _ := hex.DecodeString(id)
	return base64.StdEncoding.EncodeToString(b)
}

func wgAttr(k, v string) string {
	return fmt.Sprintf(`{"key":%q,"value":{"stringValue":%q}}`, k, v)
}

func wgAttrInt(k, v string) string {
	return fmt.Sprintf(`{"key":%q,"value":{"intValue":%q}}`, k, v)
}

func wgLink(trace, span string) string {
	return fmt.Sprintf(`{"traceId":%q,"spanId":%q}`, wgB64(trace), wgB64(span))
}

func wgSpan(trace, span, parent, name, links, attrs string) string {
	return fmt.Sprintf(`{"traceId":%q,"spanId":%q,"parentSpanId":%q,"name":%q,"links":[%s],"attributes":[%s]}`,
		wgB64(trace), wgB64(span), parent, name, links, attrs)
}

func wgBody(spans ...string) []byte {
	return []byte(fmt.Sprintf(`{"batches":[{"scopeSpans":[{"scope":{"name":"qa"},"spans":[%s]}]}]}`, strings.Join(spans, ",")))
}

func wgAttempt(links, attrs string) string {
	return wgSpan(wgWorkerTrace, wgWorkerSpan, "", wgAttemptName, links, attrs)
}

func TestStoredWorkerGraph(t *testing.T) {
	want := workerGraphWant{Trace: wgWorkerTrace, Span: wgWorkerSpan, Name: wgAttemptName,
		CauseTrace: wgAdminTrace, CauseSpan: wgAdminSpan, Attempt: "1", Result: "retry", Outcome: "failed"}
	revokeWant := workerGraphWant{Trace: wgAdminTrace, Span: wgAdminSpan, Name: wgRevokeName}
	attrs := wgAttrInt("app.worker.attempt", "1") + "," + wgAttr("app.worker.result", "retry") + "," + wgAttr("app.flow.outcome", "failed")
	link := wgLink(wgAdminTrace, wgAdminSpan)
	revoke := wgSpan(wgAdminTrace, wgAdminSpan, "", wgRevokeName, "", "")
	if !matchesWorkerGraph(wgBody(wgAttempt(link, attrs), revoke), want) {
		t.Error("batches positive")
	}
	res := []byte(`{"resourceSpans":[{"scopeSpans":[{"spans":[` + wgAttempt(link, attrs) + `]}]}]}`)
	if !matchesWorkerGraph(res, want) {
		t.Error("resourceSpans positive")
	}
	if !matchesWorkerGraph(wgBody(revoke), revokeWant) {
		t.Error("admin.revoke positive")
	}
	bad := []struct {
		name string
		body []byte
		want workerGraphWant
	}{
		{"link-wrong-trace-right-span", wgBody(wgAttempt(wgLink(wgWrongTrace, wgAdminSpan), attrs), revoke), want},
		{"link-right-trace-wrong-span", wgBody(wgAttempt(wgLink(wgAdminTrace, wgWrongSpan), attrs), revoke), want},
		{"wrong-trace-right-span", wgBody(wgSpan(wgWrongTrace, wgWorkerSpan, "", wgAttemptName, link, attrs), revoke), want},
		{"attrs-split-across-records", wgBody(wgAttempt(link, wgAttrInt("app.worker.attempt", "1")),
			wgSpan(wgWorkerTrace, wgWrongSpan, "", wgAttemptName, link, wgAttr("app.worker.result", "retry")+","+wgAttr("app.flow.outcome", "failed")), revoke), want},
		{"wrong-attempt", wgBody(wgAttempt(link, wgAttrInt("app.worker.attempt", "2")+","+wgAttr("app.worker.result", "retry")+","+wgAttr("app.flow.outcome", "failed")), revoke), want},
		{"wrong-result", wgBody(wgAttempt(link, wgAttrInt("app.worker.attempt", "1")+","+wgAttr("app.worker.result", "failed")+","+wgAttr("app.flow.outcome", "failed")), revoke), want},
		{"wrong-outcome", wgBody(wgAttempt(link, wgAttrInt("app.worker.attempt", "1")+","+wgAttr("app.worker.result", "retry")+","+wgAttr("app.flow.outcome", "error")), revoke), want},
		{"wrong-attempt-type", wgBody(wgAttempt(link, strings.Replace(attrs, "intValue", "stringValue", 1))), want},
		{"duplicate-attribute", wgBody(wgAttempt(link, attrs+","+wgAttrInt("app.worker.attempt", "1"))), want},
		{"extra-link", wgBody(wgAttempt(link+","+link, attrs)), want},
		{"no-link", wgBody(wgAttempt("", attrs), revoke), want},
		{"non-root", wgBody(wgSpan(wgWorkerTrace, wgWorkerSpan, wgB64(wgAdminSpan), wgAttemptName, link, attrs), revoke), want},
		{"duplicate-spans", wgBody(wgAttempt(link, attrs), wgAttempt(link, attrs)), want},
		{"malformed-json", []byte(`{"batches":[{"scopeSpans":`), want},
	}
	for _, c := range bad {
		if matchesWorkerGraph(c.body, c.want) {
			t.Errorf("negative %s accepted", c.name)
		}
	}
}
