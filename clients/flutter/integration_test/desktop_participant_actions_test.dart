import 'dart:io';

import 'package:integration_test/integration_test.dart';

import '../test/participant_actions/commands_test.dart' as commands;
import '../test/participant_actions/entries_test.dart' as entries;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  if (Platform.isWindows || Platform.isMacOS) {
    entries.main();
    commands.main();
  }
}
