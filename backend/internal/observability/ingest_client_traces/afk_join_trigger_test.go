package ingestclienttraces

import "testing"

func TestAFKJoinTriggerIsBoundedAndOptional(t *testing.T) {
	for _, tc := range []struct {
		name, trigger string
		accepted      bool
	}{
		{"AFK", "afk_move", true},
		{"legacy", "", true},
		{"unknown", "private-channel-id", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			span := flowSpan()
			span.Name = "voice.join"
			for _, attr := range span.Attributes {
				if attr.Key == "app.flow.name" {
					attr.Value = flowAttr(attr.Key, "voice.join").Value
				}
				if attr.Key == "app.flow.stage" {
					attr.Value = flowAttr(attr.Key, "ready").Value
				}
			}
			if tc.trigger != "" {
				span.Attributes = append(span.Attributes, flowAttr("app.voice.join.trigger", tc.trigger))
			}
			output, result := sanitizeBatch(flowBatch(span), "web", "11111111111111111111111111111111", "verified")
			if result.Fatal || (result.Accepted == 1) != tc.accepted {
				t.Fatalf("unexpected relay result: %+v", result)
			}
			if tc.accepted {
				got := output.ResourceSpans[0].ScopeSpans[0].Spans[0]
				value := spanField(got, "app.voice.join.trigger")
				if tc.trigger != "" && value != tc.trigger || tc.trigger == "" && value != nil {
					t.Fatalf("unexpected trigger: %v", value)
				}
			}
		})
	}
}

func TestAFKJoinTriggerRejectsUnrelatedFlows(t *testing.T) {
	span := flowSpan()
	span.Attributes = append(span.Attributes, flowAttr("app.voice.join.trigger", "afk_move"))
	_, result := sanitizeBatch(flowBatch(span), "web", "11111111111111111111111111111111", "verified")
	if result.Fatal || result.Rejected != 1 || result.Accepted != 0 {
		t.Fatalf("unrelated flow was not rejected: %+v", result)
	}
}
