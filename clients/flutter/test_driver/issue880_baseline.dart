import 'dart:convert';
import 'dart:io';

import 'package:integration_test/integration_test_driver.dart';

Future<void> main() async {
  final directory = Platform.environment['BOOHTACORD_NATIVE_CAPTURE_DIR'];
  if (directory == null || !directory.contains('.out'))
    throw StateError('Owned output required');
  await integrationDriver(
    responseDataCallback: (data) async {
      if (data == null || data['status'] != 'COMPLETE')
        throw StateError('Baseline did not finish');
      final images = Map<String, dynamic>.from(data['screenshots'] as Map);
      for (final entry in images.entries) {
        if (!{'populated', 'electron880-flutter-listener'}.contains(entry.key))
          throw StateError('Unknown capture');
        await File('$directory/${entry.key}.png')
            .writeAsBytes(base64Decode(entry.value as String));
      }
      final report = Map<String, dynamic>.from(data)..remove('screenshots');
      await File('$directory/native-report.json')
          .writeAsString(jsonEncode(report));
    },
  );
}
