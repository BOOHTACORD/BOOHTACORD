import 'dart:io';

import 'package:integration_test/integration_test.dart';

import '../test/participant_volume_keyboard_test.dart' as volume;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  if (Platform.isWindows || Platform.isMacOS) volume.main();
}
