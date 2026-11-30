package voicerecovery

import common "go.opentelemetry.io/proto/otlp/common/v1"

var events = map[string]bool{"start": true, "retry": true, "success": true, "cancel": true, "terminal": true}
var reasons = map[string]bool{"none": true, "network": true, "access": true, "conflict": true, "channel": true, "user": true, "other": true}

func Has(input []*common.KeyValue) bool {
	for _, attr := range input {
		if attr != nil && attr.Key == "app.voice.recovery.event" {
			return true
		}
	}
	return false
}

// Clean accepts only bounded, typed fields. A malformed record contains no event.
func Clean(input []*common.KeyValue, platform string) []*common.KeyValue {
	output := []*common.KeyValue{{Key: "client.platform", Value: &common.AnyValue{Value: &common.AnyValue_StringValue{StringValue: platform}}}}
	found := map[string]*common.KeyValue{}
	for _, attr := range input {
		if attr == nil || attr.Value == nil {
			continue
		}
		switch attr.Key {
		case "app.voice.recovery.event", "app.voice.recovery.reason", "app.voice.recovery.attempt", "app.voice.recovery.duration_ms", "app.voice.recovery.delay_ms":
			if found[attr.Key] != nil {
				return output
			}
			found[attr.Key] = attr
		}
	}
	ev, reason := found["app.voice.recovery.event"], found["app.voice.recovery.reason"]
	attempt, duration := found["app.voice.recovery.attempt"], found["app.voice.recovery.duration_ms"]
	delay := found["app.voice.recovery.delay_ms"]
	if ev == nil || reason == nil || attempt == nil || duration == nil || delay == nil {
		return output
	}
	e, ok := ev.Value.Value.(*common.AnyValue_StringValue)
	if !ok || !events[e.StringValue] {
		return output
	}
	r, ok := reason.Value.Value.(*common.AnyValue_StringValue)
	if !ok || !reasons[r.StringValue] {
		return output
	}
	a, ok := attempt.Value.Value.(*common.AnyValue_IntValue)
	if !ok || a.IntValue < 0 || a.IntValue > 10000 {
		return output
	}
	d, ok := duration.Value.Value.(*common.AnyValue_IntValue)
	if !ok || d.IntValue < 0 || d.IntValue > 604800000 {
		return output
	}
	b, ok := delay.Value.Value.(*common.AnyValue_IntValue)
	if !ok || b.IntValue < 0 || b.IntValue > 36000 {
		return output
	}
	return append(output, ev, reason, attempt, duration, delay)
}
