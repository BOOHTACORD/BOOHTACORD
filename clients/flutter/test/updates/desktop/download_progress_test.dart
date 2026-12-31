import 'package:boohtacord_desktop/src/features/updates/controller.dart';
import 'package:boohtacord_desktop/src/features/updates/model.dart';
import 'package:boohtacord_desktop/src/features/updates/desktop/coordinator.dart';
import 'package:flutter/material.dart';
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
      expect(find.textContaining('%'), findsNothing);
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
      expect(find.text('50%'), findsOneWidget);
      desktop.report(
        DesktopUpdatePhase.downloading,
        bytes: 1048575,
        size: 1048576,
      );
      await tester.pump();
      expect(find.text('99%'), findsOneWidget);
      desktop.report(DesktopUpdatePhase.failed);
      await tester.pump();
      expect(find.textContaining('%'), findsNothing);
      expect(find.text('Повторить'), findsOneWidget);
      await tester.tap(find.text('Повторить'));
      await tester.pumpAndSettle();
      expect(fixture.checks, 1);
      expect(desktop.restarts, 0);
      desktop.report(DesktopUpdatePhase.downloading, size: 1048576);
      await tester.pump();
      expect(find.text('0%'), findsOneWidget);
      await tester.tap(find.text('Приостановить'));
      await tester.pump();
      expect(desktop.phase, DesktopUpdatePhase.available);
    },
  );
}
