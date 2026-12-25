import 'package:boohtacord_desktop/src/theme.dart';
import 'package:boohtacord_desktop/src/design/action_button.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('keyboard command retains size and name while busy at 2x', (
    tester,
  ) async {
    var calls = 0;
    Widget subject({bool loading = false, bool disabled = false}) =>
        MaterialApp(
          theme: guildTheme(),
          home: Scaffold(
            body: MediaQuery(
              data: const MediaQueryData(textScaler: TextScaler.linear(2)),
              child: SizedBox(
                width: 210,
                child: ActionButton(
                  autofocus: true,
                  icon: Icons.archive,
                  label: 'Архивировать канал',
                  semanticLabel: 'В архив',
                  variant: ActionButtonVariant.destructive,
                  onPressed: disabled ? null : () => calls++,
                  loading: loading,
                ),
              ),
            ),
          ),
        );
    final button = find.byType(FilledButton);
    await tester.pumpWidget(subject());
    await tester.pumpAndSettle();
    final size = tester.getSize(button);
    expect(size.height, greaterThan(GcLayout.touchTargetSize));
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    expect(calls, 1);
    await tester.pumpWidget(subject(loading: true));
    await tester.pump();
    expect(tester.getSize(button), size);
    final node = tester.getSemantics(button);
    expect(node.label, contains('В архив'));
    expect(node.value, contains('Выполняется'));
    await tester.tap(button);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpWidget(subject(disabled: true));
    await tester.tap(button);
    expect(calls, 1);
    expect(tester.takeException(), isNull);
  });
}
