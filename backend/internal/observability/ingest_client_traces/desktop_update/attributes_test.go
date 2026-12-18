package desktopupdate

import (
	commonpb "go.opentelemetry.io/proto/otlp/common/v1"
	"testing"
)

func TestClosedVocabularyDropsUnboundedValues(t *testing.T) {
	input := []*commonpb.KeyValue{
		{Key: "phase", Value: &commonpb.AnyValue{Value: &commonpb.AnyValue_StringValue{StringValue: "download"}}},
		{Key: "reason", Value: &commonpb.AnyValue{Value: &commonpb.AnyValue_StringValue{StringValue: "/Users/private/file"}}},
		{Key: "draft", Value: &commonpb.AnyValue{Value: &commonpb.AnyValue_StringValue{StringValue: "private text"}}},
	}
	out := Clean(input, "macos")
	if len(out) != 2 {
		t.Fatalf("unexpected attribute count %d", len(out))
	}
	for _, a := range out {
		if a.Key != "platform" && a.Key != "phase" {
			t.Fatal("unbounded attribute retained")
		}
	}
}

func TestDesktopClientVersionIsSeparateFromTargetAndPrivateIdentity(t *testing.T) {
	input := []*commonpb.KeyValue{}
	for key, value := range map[string]string{
		"phase": "failed", "reason": "native_apply", "version": "1.0.2",
		"app.client.version": "1.0.61", "platform": "macos",
		"session.id": "private-session", "user.id": "private-account",
	} {
		input = append(input, &commonpb.KeyValue{Key: key, Value: &commonpb.AnyValue{Value: &commonpb.AnyValue_StringValue{StringValue: value}}})
	}
	values := map[string]string{}
	for _, a := range Clean(input, "windows") {
		values[a.Key] = a.Value.GetStringValue()
	}
	if len(values) != 5 || values["app.client.version"] != "1.0.61" || values["version"] != "1.0.2" || values["platform"] != "windows" {
		t.Fatalf("unexpected desktop update fields: %v", values)
	}
	for _, a := range input {
		if a.Key == "app.client.version" {
			a.Value = &commonpb.AnyValue{Value: &commonpb.AnyValue_StringValue{StringValue: "private/path"}}
		}
	}
	for _, a := range Clean(input, "windows") {
		if a.Key == "app.client.version" {
			t.Fatal("invalid client version retained")
		}
	}
}
