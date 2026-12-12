import 'dart:convert';
import 'dart:io';

import 'package:integration_test/integration_test_driver.dart';

Future<void> main() async {
  final output = Platform.environment['BOOHTACORD_NATIVE_CAPTURE_DIR'];
  if (output == null) throw StateError('Owned native output required');
  await integrationDriver(
    responseDataCallback: (data) async {
      if (data == null || data['status'] != 'PASS') {
        throw StateError('Native recovery did not pass');
      }
      final captures = data['screenshots'] as Map<String, dynamic>;
      final roles = (data['outage_roles'] as List<dynamic>).cast<String>();
      if (!{'api', 'sfu', 'api,sfu'}.contains(roles.join(','))) {
        throw StateError('Actual native outage roles required');
      }
      final expected = {
        'populated',
        'native-before-outage',
        roles.contains('sfu')
            ? 'native-recovering'
            : 'native-api-outage-media-connected',
        'native-recovered',
        'native-left',
      };
      if (captures.keys.toSet().difference(expected).isNotEmpty ||
          captures.length != expected.length) {
        throw StateError('All five recovery captures required');
      }
      for (final entry in captures.entries) {
        final bytes = base64Decode(entry.value as String);
        if (bytes.length < 33 || bytes.length > 4000000 || bytes[0] != 137) {
          throw StateError('Invalid native PNG');
        }
        await File('$output/${entry.key}.png').writeAsBytes(bytes);
      }
      final report = Map<String, dynamic>.from(data)..remove('screenshots');
      await File('$output/scenario.json').writeAsString(jsonEncode(report));
    },
  );
}
