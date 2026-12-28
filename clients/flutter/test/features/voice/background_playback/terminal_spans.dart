import 'dart:typed_data';

import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter_test/flutter_test.dart';

Iterable<proto.Span> checkedPlaybackSpans(List<Uint8List> exports) {
  final spans = exports
      .expand(
        (b) => proto.ExportTraceServiceRequest.fromBuffer(b).resourceSpans,
      )
      .expand((r) => r.scopeSpans)
      .expand((s) => s.spans)
      .where(
        (span) =>
            span.name == 'voice.background' &&
            span.attributes.any(
              (a) =>
                  a.key == 'app.flow.record' &&
                  a.value.stringValue == 'terminal',
            ),
      );
  String field(proto.Span span, String key) =>
      span.attributes.singleWhere((a) => a.key == key).value.stringValue;
  expect(
    spans.map(
      (span) => [
        field(span, 'app.flow.stage'),
        field(span, 'app.flow.outcome'),
        field(span, 'app.flow.reason'),
      ],
    ),
    [
      ['authorize', 'rejected', 'conflict'],
      ['authorize', 'failed', 'dependency'],
      ['authorize', 'timeout', 'deadline'],
      ['request', 'rejected', 'conflict'],
      ['request', 'timeout', 'deadline'],
      ['request', 'failed', 'dependency'],
      ['request', 'cancelled', 'generation_changed'],
      ['request', 'failed', 'dependency'],
      ['request', 'timeout', 'deadline'],
      ['ready', 'success', 'none'],
      ['stop', 'failed', 'dependency'],
    ],
  );
  return spans;
}
