import 'package:boohtacord_desktop/src/features/updates/controller.dart';
import 'package:boohtacord_desktop/src/features/updates/model.dart';
import 'package:boohtacord_desktop/src/features/updates/desktop/coordinator.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'update_card_fixture.dart';

void main() {
  late UpdateCardFixture fixture;
  late UpdateController updates;
  late TestDesktopCoordinator desktop;
  setUp(() {
    fixture = UpdateCardFixture();
    updates = fixture.updates;
    desktop = fixture.desktop;
  });
  tearDown(() => updates.dispose());
  testWidgets(
    'download can acquire a total without restarting or duplicate actions',
    (tester) async {
      desktop.phase = DesktopUpdatePhase.downloading;
      desktop.received = 12 * 1048576;
      updates.result = UpdateResult.updateAvailable;
      await fixture.showCard(tester);
      double? progress() => tester
          .widget<LinearProgressIndicator>(find.byType(LinearProgressIndicator))
          .value;
      expect(progress(), isNull);
      expect(find.text('Загружено 12,0 МБ'), findsOneWidget);
      expect(find.text('Обновить'), findsNothing);
      expect(find.text('Проверить обновления'), findsNothing);
      desktop.report(
        DesktopUpdatePhase.downloading,
        bytes: 12 * 1048576,
        size: 24 * 1048576,
      );
      await tester.pump();
      expect(progress(), .5);
      expect(find.text('Загружено 12,0 / 24,0 МБ'), findsOneWidget);
      await tester.tap(find.text('Приостановить'));
      await tester.pump();
      expect(desktop.phase, DesktopUpdatePhase.available);
    },
  );
  testWidgets(
    'retained check remains dated and stale, details toggle with the keyboard',
    (tester) async {
      updates
        ..result = UpdateResult.currentAhead
        ..status = UpdateCheckStatus.error
        ..stale = true
        ..lastSuccessfulCheckAt = DateTime(2026, 1, 3, 7, 9, 11);
      await fixture.showCard(tester);
      expect(find.textContaining('1.0.1'), findsOneWidget);
      expect(find.textContaining('данные устарели'), findsOneWidget);
      expect(find.textContaining('03.01.2026, 07:09'), findsOneWidget);
      expect(find.textContaining('UTC'), findsNothing);
      final details = find.text('Подробности');
      Focus.of(tester.element(details)).requestFocus();
      await tester.pump();
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(find.textContaining('07:09:11 UTC'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.space);
      await tester.pumpAndSettle();
      expect(find.textContaining('UTC'), findsNothing);
      expect(desktop.phase, DesktopUpdatePhase.idle);
    },
  );

  testWidgets('only the confirmed restart action can start installation', (
    tester,
  ) async {
    desktop.phase = DesktopUpdatePhase.verifying;
    await fixture.showCard(tester);
    for (final phase in [
      DesktopUpdatePhase.verifying,
      DesktopUpdatePhase.staging,
    ]) {
      desktop.report(phase);
      await tester.pump();
      expect(
        tester
            .widget<LinearProgressIndicator>(
              find.byType(LinearProgressIndicator),
            )
            .value,
        isNull,
      );
      expect(find.text('Перезапустить'), findsNothing);
    }
    desktop.report(DesktopUpdatePhase.readyToRestart);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Подробности'));
    await tester.pumpAndSettle();
    expect(desktop.restarts, 0);
    await tester.tap(find.text('Перезапустить'));
    await tester.pumpAndSettle();
    expect(find.textContaining('передачи файлов'), findsOneWidget);
    await tester.tap(find.text('Продолжить работу'));
    await tester.pumpAndSettle();
    expect(desktop.restarts, 0);
    await tester.tap(find.text('Перезапустить'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Перезапустить').last);
    await tester.pumpAndSettle();
    expect(desktop.restarts, 1);
  });
}
