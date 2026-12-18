import 'dart:convert';

import 'package:boohtacord_desktop/src/app_version.dart';
import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

Future<void> verifyStoredDesktopUpdates(
  List<proto.Span> spans,
  String endpoint,
) async {
  final base = Uri.parse(endpoint);
  expect(base.scheme, 'http');
  expect(base.host, '127.0.0.1');
  final client = http.Client();
  try {
    final deadline = DateTime.now().add(const Duration(seconds: 30));
    for (final span in spans) {
      final trace = span.traceId
          .map((b) => b.toRadixString(16).padLeft(2, '0'))
          .join();
      final phase = span.attributes
          .singleWhere((a) => a.key == 'phase')
          .value
          .stringValue;
      http.Response? stored;
      while (DateTime.now().isBefore(deadline)) {
        final response = await client.get(
          Uri.parse('$endpoint/api/traces/$trace'),
        );
        if (response.statusCode == 200) {
          stored = response;
          break;
        }
        await Future<void>.delayed(const Duration(milliseconds: 250));
      }
      expect(
        stored,
        isNotNull,
        reason: 'desktop update phase absent from Tempo',
      );
      final document = jsonDecode(stored!.body) as Map<String, dynamic>;
      final batches =
          (document['batches'] ?? document['resourceSpans']) as List<dynamic>;
      final records = batches
          .expand((b) => b['scopeSpans'] as List<dynamic>)
          .expand((s) => s['spans'] as List<dynamic>);
      final record = records.singleWhere((r) => r['name'] == 'desktop.update');
      final fields = {
        for (final a in record['attributes'] as List<dynamic>)
          a['key']: a['value'],
      };
      expect(fields['phase']['stringValue'], phase);
      expect(fields['app.client.version']['stringValue'], appVersionName);
      expect(fields['version']['stringValue'], '1.0.2');
      expect(fields['platform']['stringValue'], 'windows');
      expect(
        fields.keys.toSet().intersection({
          'user.id',
          'session.id',
          'app.schema.version',
        }),
        isEmpty,
      );
      if (phase == 'failed') {
        expect(fields['reason']['stringValue'], 'native_apply');
      }
    }
  } finally {
    client.close();
  }
}
