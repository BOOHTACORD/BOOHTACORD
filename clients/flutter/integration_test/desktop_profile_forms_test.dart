import 'dart:io';

import 'package:integration_test/integration_test.dart';

import '../test/admin_accessibility/account_draft_test.dart' as admin;
import '../test/desktop_profile_navigation_test.dart' as profile;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  if (Platform.isWindows) {
    profile.main();
    admin.main();
  }
}
