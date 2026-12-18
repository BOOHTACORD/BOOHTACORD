import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

Iterable<Map<String, dynamic>> _panels(List<dynamic> rows) sync* {
  for (final row in rows) {
    yield row as Map<String, dynamic>;
    yield* _panels(row['panels'] as List<dynamic>? ?? []);
  }
}

Future<void> verifyPlaybackPanels(
  http.Client client,
  Uri grafana,
  Map<String, String> outcomes,
  String visit,
  String binding,
) async {
  final response = await client.get(
    grafana.resolve('/api/dashboards/uid/boohtacord-traces'),
  );
  expect(response.statusCode, 200);
  final dashboard = jsonDecode(response.body)['dashboard'];
  final source = jsonDecode(
    File('../../docker/observability/dashboards/traces.json')
        .readAsStringSync(),
  );
  final remotePanels = _panels(dashboard['panels']);
  final sourcePanels = _panels(source['panels']);
  final variables = {
    'producer': 'boohtacord-${Platform.operatingSystem}',
    'user': '11111111-1111-4111-8111-111111111111',
    'session': binding,
    'visit': visit,
    'flow': '.*',
    'operation': 'voice[.]background',
    'outcome': '.*',
    'media': '.*',
    'client_version': '.*',
    'platform': '.*',
  };
  final allIds = outcomes.keys.toSet();
  final groups = {
    41: allIds,
    43: outcomes.entries
        .where((e) => ['failed', 'timeout'].contains(e.value))
        .map((e) => e.key)
        .toSet(),
    50: outcomes.entries
        .where((e) => ['rejected', 'cancelled'].contains(e.value))
        .map((e) => e.key)
        .toSet(),
  };
  for (final entry in groups.entries) {
    String query(Map<String, dynamic> panel) =>
        panel['targets'][0]['query'] as String;
    var expression = query(
      remotePanels.singleWhere((p) => p['id'] == entry.key),
    );
    expect(
      expression,
      query(sourcePanels.singleWhere((p) => p['id'] == entry.key)),
    );
    for (final variable in variables.entries) {
      expression = expression.replaceAll(
        '\${${variable.key}:regex}',
        variable.value,
      );
    }
    expect(expression, isNot(contains(r'${')));
    final expectedIds = entry.value;
    final deadline = DateTime.now().add(const Duration(seconds: 20));
    var matches = <String>{};
    while (DateTime.now().isBefore(deadline)) {
      final result = await client.get(
        grafana
            .resolve('/api/datasources/proxy/uid/boohtacord_tempo/api/search')
            .replace(
              queryParameters: {'q': expression, 'limit': '500', 'spss': '50'},
            ),
      );
      if (result.statusCode == 200) {
        final traces =
            jsonDecode(result.body)['traces'] as List<dynamic>? ?? [];
        matches = traces
            .map((t) => (t['traceID'] as String).padLeft(32, '0'))
            .toSet()
            .intersection(allIds);
        if (matches.containsAll(expectedIds)) break;
      }
      await Future<void>.delayed(const Duration(milliseconds: 250));
    }
    expect(matches.length, expectedIds.length, reason: 'panel ${entry.key}');
    expect(matches.containsAll(expectedIds), isTrue);
    stdout.writeln(
      'Grafana panel ${entry.key}: ${matches.length} expected playback terminal traces',
    );
  }
}
