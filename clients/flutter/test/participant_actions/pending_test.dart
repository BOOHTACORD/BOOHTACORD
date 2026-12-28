import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fixture.dart';
import 'screen.dart';

void main() {
  testWidgets('closing and reopening the menu cannot repeat a pending kick', (
    t,
  ) async {
    final api = TestApi();
    final state = TestState(api);
    addTearDown(state.dispose);
    await showActions(t, state, GlobalKey(), [], false);
    final more = find.byKey(const ValueKey('member-actions:$id'));
    final kick = find.text('Отключить от голоса');
    await t.tap(more);
    await t.pumpAndSettle();
    await t.ensureVisible(kick);
    await t.tap(kick);
    await t.pumpAndSettle();
    await t.tap(find.text('Отключить'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 500));
    expect(api.kicks, hasLength(1));
    await t.sendKeyEvent(LogicalKeyboardKey.escape);
    await t.pumpAndSettle();
    await t.tap(more);
    await t.pump();
    await t.pump(const Duration(milliseconds: 400));
    expect(find.text('Сообщение'), findsOneWidget);
    expect(kick, findsNothing);
    state.peer = Peer();
    state.session.changed();
    await t.pumpAndSettle();
    expect(find.text('Сообщение'), findsNothing);
    await t.tap(more);
    await t.pumpAndSettle();
    expect(kick, findsOneWidget);
    api.kicks.single.complete(1);
    await t.pumpAndSettle();
    expect(kick, findsOneWidget);
    expect(find.textContaining('отозвано'), findsNothing);
  });
}
