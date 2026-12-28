import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

import 'build_identity.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Windows debug build identity without media', (tester) async {
    final files = await tester.runAsync(probeBuild);
    expect(files, isNotNull);
    debugPrint(jsonEncode({'build': files}));
  }, skip: !Platform.isWindows);
}
