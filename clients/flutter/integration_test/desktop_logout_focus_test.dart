import 'dart:io';

import 'package:integration_test/integration_test.dart';

import '../test/desktop_logout_focus_test.dart' as logout;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  if (Platform.isWindows || Platform.isMacOS) logout.main();
}
