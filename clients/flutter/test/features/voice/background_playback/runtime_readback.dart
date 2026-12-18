import 'dart:convert';
import 'dart:io';

import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import 'runtime_dashboard_queries.dart';

String _hex(List<int> bytes) =>
    bytes.map((byte) => byte.toRadixString(16).padLeft(2, '0')).join();

String _field(proto.Span span, String key) =>
    span.attributes.singleWhere((a) => a.key == key).value.stringValue;

Map<String, dynamic> _attributes(dynamic attributes) => {
  for (final item in attributes as List<dynamic>)
    item['key'] as String: item['value'],
};

Uri playbackRuntimeUrl(String value) {
  final uri = Uri.parse(value);
  expect(uri.scheme, 'http');
  expect(uri.host, '127.0.0.1');
  expect(uri.userInfo, isEmpty);
  return uri;
}

Future<void> verifyStoredPlayback(
  Iterable<proto.Span> spans,
  String binding,
  Map<String, String> env,
) async {
  final tempo = playbackRuntimeUrl(env['TRACE_QA_TEMPO_URL']!);
  final client = http.Client();
  final expected = spans.toList();
  try {
    final pending = {for (final span in expected) _hex(span.traceId): span};
    expect(pending.length, expected.length);
    final deadline = DateTime.now().add(const Duration(seconds: 20));
    while (pending.isNotEmpty && DateTime.now().isBefore(deadline)) {
      for (final id in pending.keys.toList()) {
        final response = await client.get(tempo.resolve('/api/traces/$id'));
        if (response.statusCode != 200) continue;
        final doc = jsonDecode(response.body) as Map<String, dynamic>;
        final expectedSpan = pending[id]!;
        final matches = <Map<String, dynamic>>[];
        for (final resource in doc['batches'] ?? doc['resourceSpans']) {
          final attrs = _attributes(resource['resource']['attributes']);
          for (final scope in resource['scopeSpans']) {
            for (final span in scope['spans']) {
              if (span['spanId'] != base64Encode(expectedSpan.spanId)) continue;
              expect(
                attrs['service.name']['stringValue'],
                'boohtacord-${Platform.operatingSystem}',
              );
              matches.add(_attributes(span['attributes']));
              expect(span['name'], 'voice.background');
              expect(
                span['traceId'] == base64Encode(expectedSpan.traceId),
                isTrue,
                reason: 'stored trace identity mismatch',
              );
            }
          }
        }
        if (matches.isEmpty) continue;
        expect(matches.length, 1, reason: 'duplicate terminal span');
        final attributes = matches.single;
        for (final key in [
          'app.flow.stage',
          'app.flow.outcome',
          'app.flow.reason',
          'app.flow.id',
          'app.visit.id',
        ]) {
          expect(
            attributes[key]['stringValue'] == _field(expectedSpan, key),
            isTrue,
            reason: 'stored terminal field mismatch: $key',
          );
        }
        expect(
          attributes['session.id']['stringValue'] == binding,
          isTrue,
          reason: 'stored session attribution mismatch',
        );
        expect(attributes['app.provenance']['stringValue'], 'client_observed');
        expect(attributes['app.flow.record']['stringValue'], 'terminal');
        pending.remove(id);
      }
      if (pending.isNotEmpty) {
        await Future<void>.delayed(const Duration(milliseconds: 250));
      }
    }
    expect(
      pending.length,
      0,
      reason: 'stored background playback terminals absent',
    );
    if (env['TRACE_QA_GRAFANA_URL'] case final String grafana) {
      await verifyPlaybackPanels(
        client,
        playbackRuntimeUrl(grafana),
        {
          for (final span in expected)
            _hex(span.traceId): _field(span, 'app.flow.outcome'),
        },
        _field(expected.first, 'app.visit.id'),
        binding,
      );
    }
    stdout.writeln(
      'Native Flutter fixture: ${expected.length} exact playback terminal spans stored',
    );
  } finally {
    client.close();
  }
}
