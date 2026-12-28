import 'dart:io';

import 'package:integration_test/integration_test.dart';

import '../test/channel_commands/menu_test.dart' as commands;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  if (Platform.isWindows || Platform.isMacOS) commands.main();
}
