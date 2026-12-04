package ingestclienttraces

import "testing"

func TestSessionCheckOutcomesAreBoundedAndOldFlowsRemainAccepted(t *testing.T) {
	for _, reason := range []string{"auth_revoked", "session_check_inconclusive"} {
		span := flowSpan()
		span.Name = "realtime.session_check"
		for _, attr := range span.Attributes {
			if attr.Key == "app.flow.name" {
				attr.Value = flowAttr(attr.Key, span.Name).Value
			}
		}
		span.Attributes = append(span.Attributes, flowAttr("app.flow.reason", reason))
		result, receipt := sanitizeBatch(flowBatch(span), "web", "11111111111111111111111111111111", "verified")
		if receipt.Fatal || receipt.Accepted != 1 {
			t.Fatalf("reason %s: %+v", reason, receipt)
		}
		stored := result.ResourceSpans[0].ScopeSpans[0].Spans[0]
		if spanField(stored, "app.flow.reason") != reason || spanField(stored, "dm.body") != nil {
			t.Fatalf("sanitization failed for %s", reason)
		}
	}
	_, legacy := sanitizeBatch(flowBatch(flowSpan()), "web", "11111111111111111111111111111111", "verified")
	if legacy.Fatal || legacy.Accepted != 1 {
		t.Fatalf("existing span rejected: %+v", legacy)
	}
}
