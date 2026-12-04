//go:build tracing_runtime

package ingestclienttraces

import (
	"bytes"

	commonpb "go.opentelemetry.io/proto/otlp/common/v1"
	tracepb "go.opentelemetry.io/proto/otlp/trace/v1"
	"google.golang.org/protobuf/proto"
)

func issue835RuntimeSpans(first *tracepb.Span) (*tracepb.Span, *tracepb.Span, *tracepb.Span) {
	recovery := proto.Clone(first).(*tracepb.Span)
	recovery.Name = "realtime.reconnect"
	recovery.SpanId = bytes.Repeat([]byte{7}, 8)
	for _, attr := range recovery.Attributes {
		switch attr.Key {
		case "app.flow.name":
			attr.Value = flowAttr(attr.Key, "realtime.reconnect").Value
		case "app.flow.stage":
			attr.Value = flowAttr(attr.Key, "ready").Value
		case "app.flow.outcome":
			attr.Value = flowAttr(attr.Key, "success").Value
		}
	}
	recovery.Attributes = append(recovery.Attributes, flowAttr("app.realtime.trigger", "socket_error"))
	recovery.Attributes = append(recovery.Attributes, &commonpb.KeyValue{Key: "app.realtime.recovery.duration_ms", Value: &commonpb.AnyValue{Value: &commonpb.AnyValue_IntValue{IntValue: 3000}}})
	background := proto.Clone(first).(*tracepb.Span)
	background.Name = "voice.background"
	background.SpanId = bytes.Repeat([]byte{8}, 8)
	for _, attr := range background.Attributes {
		switch attr.Key {
		case "app.flow.name":
			attr.Value = flowAttr(attr.Key, "voice.background").Value
		case "app.flow.stage":
			attr.Value = flowAttr(attr.Key, "request").Value
		case "app.flow.outcome":
			attr.Value = flowAttr(attr.Key, "failed").Value
		}
	}
	background.Attributes = append(background.Attributes, flowAttr("app.flow.reason", "dependency"))
	check := proto.Clone(first).(*tracepb.Span)
	check.Name = "realtime.session_check"
	check.SpanId = bytes.Repeat([]byte{6}, 8)
	for _, attr := range check.Attributes {
		switch attr.Key {
		case "app.flow.name":
			attr.Value = flowAttr(attr.Key, "realtime.session_check").Value
		case "app.flow.stage":
			attr.Value = flowAttr(attr.Key, "authorize").Value
		case "app.flow.outcome":
			attr.Value = flowAttr(attr.Key, "rejected").Value
		}
	}
	check.Attributes = append(check.Attributes, flowAttr("app.flow.reason", "auth_revoked"))
	return recovery, background, check
}
