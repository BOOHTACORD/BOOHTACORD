import 'dart:io';

import 'package:integration_test/integration_test.dart';

import '../test/message_social/toolbar_test.dart' as messages;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  if (Platform.isWindows || Platform.isMacOS) messages.main();
}
