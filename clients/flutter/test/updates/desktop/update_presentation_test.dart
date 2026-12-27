import 'package:boohtacord_desktop/src/features/updates/desktop/coordinator.dart';
import 'package:boohtacord_desktop/src/features/updates/desktop/update_format.dart';
import 'package:boohtacord_desktop/src/features/updates/desktop/update_presentation.dart';
import 'package:boohtacord_desktop/src/features/updates/model.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'update_card_fixture.dart';

void main() {
  test('bytes and local dates use readable units and an explicit zone', () {
    expect(downloadDisplay(0, 0).progress, isNull);
    expect(downloadDisplay(0, 0).label, 'Загружено 0 Б');
    expect(downloadDisplay(0, 1).label, 'Загружено 0 / 1 Б');
    expect(downloadDisplay(0, -1).progress, isNull);
    expect(
      downloadDisplay(12 << 30, 24 << 30).label,
      'Загружено 12,0 / 24,0 ГБ',
    );
    expect(downloadDisplay(2, 1).progress, 1);
    expect(downloadDisplay(1 << 20, 1).label, 'Загружено 1048576 / 1 Б');
    expect(
      checkedTime(DateTime(2026, 1, 2, 3, 4, 5), detailed: true),
      matches(RegExp(r'^02\.01\.2026, 03:04:05 UTC[+-]\d\d:\d\d$')),
    );
  });

  test('all comparisons and transactions have distinct states', () {
    final fixture = UpdateCardFixture();
    addTearDown(fixture.updates.dispose);
    final info = UpdatePresentation(fixture.updates);
    fixture.updates.result = UpdateResult.upToDate;
    expect(info.stage, 'Ещё не проверено');
    fixture.updates.lastSuccessfulCheckAt = DateTime(2026);
    final comparisons = <String>{};
    for (final result in UpdateResult.values) {
      fixture.updates.result = result;
      comparisons.add(info.stage);
    }
    expect(comparisons.length, UpdateResult.values.length);
    final stages = <String>{};
    for (final phase in DesktopUpdatePhase.values) {
      fixture.desktop.phase = phase;
      stages.add(info.stage);
    }
    expect(stages.length, DesktopUpdatePhase.values.length);
  });

  testWidgets(
    'large-text recovery can copy only allowed fields and announces clipboard failure',
    (tester) async {
      final fixture = UpdateCardFixture();
      addTearDown(fixture.updates.dispose);
      final messenger = tester.binding.defaultBinaryMessenger;
      String? copied;
      messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') {
          if (copied != null) {
            throw PlatformException(code: 'clipboard_unavailable');
          }
          copied = call.arguments['text'] as String;
        }
        return null;
      });
      addTearDown(
        () => messenger.setMockMethodCallHandler(SystemChannels.platform, null),
      );
      tester.view.physicalSize = const Size(800, 680);
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final desktop = fixture.desktop;
      await desktop.nativeFailed(reason: 'not-a-safe-code');
      await fixture.showCard(tester);
      await tester.tap(find.text('Подробности'));
      await tester.pumpAndSettle();
      expect(find.text('Код ошибки: other'), findsOneWidget);
      final copy = find.text('Скопировать сведения');
      await tester.ensureVisible(copy);
      await tester.pumpAndSettle();
      await tester.tap(copy);
      await tester.pumpAndSettle();
      expect(copied, contains('Код ошибки: other'));
      expect(copied, isNot(contains('not-a-safe-code')));
      desktop.recovered(rolledBack: true);
      await tester.pumpAndSettle();
      expect(
        find.text('Предыдущая рабочая версия восстановлена'),
        findsOneWidget,
      );
      await tester.ensureVisible(copy);
      await tester.pumpAndSettle();
      await tester.tap(copy);
      await tester.pumpAndSettle();
      expect(find.text('Не удалось скопировать сведения'), findsOneWidget);
      expect(desktop.phase, DesktopUpdatePhase.rolledBack);
      expect(tester.takeException(), isNull);
    },
  );
}
