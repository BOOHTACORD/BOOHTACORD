package voiceaudio

import (
	"testing"

	commonpb "go.opentelemetry.io/proto/otlp/common/v1"
)

func TestNoiseAttributesAreBoundedAndDeviceDataIsDropped(t *testing.T) {
	pair := func(k, v string) *commonpb.KeyValue {
		return &commonpb.KeyValue{Key: k, Value: &commonpb.AnyValue{Value: &commonpb.AnyValue_StringValue{StringValue: v}}}
	}
	input := []*commonpb.KeyValue{pair("noise.engine", "rnnoise"), pair("noise.status", "fallback"),
		pair("noise.reason", "overload"), pair("noise.processed", "yes"), pair("noise.underrun", "no"),
		pair("noise.overrun", "yes"), pair("noise.processor_error", "no"), pair("device.id", "private"), pair("noise.model", "private")}
	got := map[string]string{}
	for _, a := range Clean(input, "web") {
		got[a.Key] = a.Value.GetStringValue()
	}
	if got["noise.engine"] != "rnnoise" || got["noise.status"] != "fallback" || got["noise.reason"] != "overload" || got["noise.overrun"] != "yes" || len(got) != 8 {
		t.Fatalf("unexpected attributes: %v", got)
	}
	if len(Clean([]*commonpb.KeyValue{pair("noise.engine", "private"), pair("noise.reason", "private")}, "web")) != 1 {
		t.Fatal("unbounded attributes retained")
	}
	got = map[string]string{}
	for _, a := range Clean([]*commonpb.KeyValue{pair("noise.engine", "rnnoise"), pair("noise.reason", "other"), pair("noise.fallback_frames", "yes")}, "android") {
		got[a.Key] = a.Value.GetStringValue()
	}
	if got["client.platform"] != "android" || got["noise.reason"] != "other" || got["noise.fallback_frames"] != "yes" {
		t.Fatalf("native attributes: %v", got)
	}
	got = map[string]string{}
	for _, a := range Clean([]*commonpb.KeyValue{pair("noise.engine", "rnnoise"), pair("noise.status", "fallback_failed")}, "web") {
		got[a.Key] = a.Value.GetStringValue()
	}
	if got["noise.status"] != "fallback_failed" {
		t.Fatalf("fallback failure: %v", got)
	}
}
