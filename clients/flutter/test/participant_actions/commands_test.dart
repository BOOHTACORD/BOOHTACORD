import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../uiux_2026/capture_support.dart';
import 'fixture.dart';
import 'screen.dart';

void main() {
  for (final scenario in ['keyboard', 'kick', 'watch']) {
    testWidgets('participant actions $scenario', (t) async {
      await loadUiuxVisualCaptureFonts();
      final api = TestApi();
      final state = TestState(api);
      addTearDown(state.dispose);
      final root = GlobalKey();
      final watching = <String>[];
      final large = scenario == 'keyboard';
      await showActions(t, state, root, watching, large);
      Future<void> tap(Finder f) async {
        await t.ensureVisible(f);
        await t.pumpAndSettle();
        await t.tap(f);
        await t.pumpAndSettle();
      }

      Future<void> key(LogicalKeyboardKey k) async {
        await t.sendKeyEvent(k);
        await t.pumpAndSettle();
      }

      final more = find.byKey(const ValueKey('member-actions:$id'));
      await tap(more);
      final watch = find.text('Смотреть экран');
      expect(watch, findsOneWidget);
      if (large) {
        for (final name in ['Открыть профиль', 'Сообщение', 'Смотреть экран']) {
          expect(
            Focus.of(t.element(find.text(name))).hasFocus,
            isTrue,
            reason: name,
          );
          await key(LogicalKeyboardKey.tab);
        }
        await key(LogicalKeyboardKey.arrowRight);
        expect(find.text('Громкость · 76%'), findsOneWidget);
        await key(LogicalKeyboardKey.tab);
        final label = Focus.of(t.element(find.text('Приглушить для меня')));
        expect(
          [label, ...label.ancestors].any((n) => n.hasPrimaryFocus),
          isTrue,
        );
        await t.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
        await key(LogicalKeyboardKey.tab);
        await t.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
        await key(LogicalKeyboardKey.arrowLeft);
        expect(find.text('Громкость · 75%'), findsOneWidget);
        await key(LogicalKeyboardKey.tab);
        await key(LogicalKeyboardKey.tab);
        await captureUiuxBoundary(
          t,
          find.byKey(root),
          fileName: 'actions-large.png',
          pixelRatio: 1,
        );
        await key(LogicalKeyboardKey.tab);
        await key(LogicalKeyboardKey.tab);
        expect(watch, findsNothing);
        expect(Focus.of(t.element(find.text('Вне меню'))).hasFocus, isTrue);
      } else if (scenario == 'kick') {
        final kick = find.text('Отключить от голоса');
        await tap(kick);
        await tap(find.text('Отмена'));
        expect(api.kicks, isEmpty);
        await tap(kick);
        await t.tap(find.text('Отключить'));
        await t.pump();
        await t.pump(const Duration(milliseconds: 400));
        expect(api.kicks, hasLength(1));
        expect(find.text('Сообщение'), findsOneWidget);
        api.kicks.single.completeError(const ApiFailure('denied', status: 403));
        await t.pumpAndSettle();
        expect(find.text('Нет прав на отключение.'), findsOneWidget);
        expect(find.byType(Slider), findsOneWidget);
      } else {
        final stale = t
            .widget<TextButton>(
              find.widgetWithText(TextButton, 'Смотреть экран'),
            )
            .onPressed!;
        (state.peer!.videoTrackPublications.single as Publication).sid =
            'second';
        stale();
        expect(watching, isEmpty);
        state.session.changed();
        await t.pumpAndSettle();
        await tap(watch);
        expect(watching, ['streamer']);
        await tap(more);
        state.user = const SessionUser(accountId: 'owner', role: 'MEMBER');
        state.session.changed();
        await t.pumpAndSettle();
        expect(watch, findsNothing);
        state.peer = null;
        await tap(more);
        expect(find.text('Сообщение'), findsOneWidget);
        expect(find.byType(Slider), findsNothing);
        expect(find.text('Отключить от голоса'), findsNothing);
      }
    });
  }
}
