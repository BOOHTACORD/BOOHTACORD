import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'capture_support.dart';

void main() {
  testWidgets('a delayed response cannot be relabelled ready', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: CircularProgressIndicator()),
    );
    final scenario = CaptureScenario(tester, find.byType(MaterialApp));
    try {
      await scenario.waitFor(
        'ready',
        () => find.text('Сохранить').evaluate().isNotEmpty,
      );
      fail('A spinner is not a loaded form');
    } on StateError catch (error) {
      expect(error.message, contains('last state: loading'));
    }
  });
}
