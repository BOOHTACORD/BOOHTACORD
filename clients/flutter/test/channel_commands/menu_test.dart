import 'package:boohtacord_desktop/src/models.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fixture.dart';

Finder channelRow(String id) =>
    find.byKey(ValueKey('workspace-channel-row:$id'));

void main() {
  testWidgets('large-text channel menu stays reachable at desktop edges', (
    t,
  ) async {
    for (final edge in [
      Alignment.topLeft,
      Alignment.topRight,
      Alignment.bottomLeft,
      Alignment.bottomRight,
    ]) {
      final state = await mountNavigation(
        t,
        manage: true,
        alignment: edge,
        textScale: 2,
      );
      final target = channelRow('voice');
      Focus.of(t.element(target)).requestFocus();
      await t.pumpAndSettle();
      await t.sendKeyEvent(LogicalKeyboardKey.contextMenu);
      await t.pumpAndSettle();
      for (final label in [
        'Перейти в канал',
        'Добавить в избранное',
        'Закрыть…',
      ]) {
        final command = find.text(label);
        expect(command.hitTestable(), findsOneWidget, reason: '$edge $label');
        final rect = t.getRect(command);
        final window = t.getRect(find.byType(Scaffold));
        expect(window.intersect(rect), rect);
      }
      await t.sendKeyEvent(LogicalKeyboardKey.escape);
      await t.pumpAndSettle();
      expect(Focus.of(t.element(target)).hasFocus, isTrue);
      expect(state.selectedChannel, text);
      expect(state.voiceChannel, isNull);
      await t.pumpWidget(const SizedBox.shrink());
    }
  });

  testWidgets(
    'right click on voice requires explicit command and confirmation',
    (t) async {
      final state = await mountNavigation(t, manage: true);
      await rightClick(t, 'Team');
      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Закрыть…'), findsOneWidget);
      expect(state.selectedChannel, text);
      await t.tap(find.text('Закрыть…'));
      await t.pumpAndSettle();
      expect(find.text('Закрыть «Team»?'), findsOneWidget);
      await t.tap(find.text('Отмена'));
      await t.pumpAndSettle();
      expect(state.selectedChannel, text);
      expect(state.voiceChannel, isNull);
      expect(Focus.of(t.element(channelRow('voice'))).hasFocus, isTrue);
    },
  );

  testWidgets(
    'member can favorite and remove the shortcut from the same menu',
    (t) async {
      final state = await mountNavigation(t);
      await rightClick(t, 'Team');
      expect(find.text('Закрыть…'), findsNothing);
      await t.tap(find.text('Добавить в избранное'));
      await t.pumpAndSettle();
      expect(channelRow('voice:favorite'), findsOneWidget);
      final shortcut = channelRow('voice:favorite');
      Focus.of(t.element(shortcut)).requestFocus();
      await t.pumpAndSettle();
      await t.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
      await t.sendKeyEvent(LogicalKeyboardKey.f10);
      await t.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
      await t.pumpAndSettle();
      await t.tap(find.text('Убрать из избранного'));
      await t.pumpAndSettle();
      expect(channelRow('voice:favorite'), findsNothing);
      expect(
        Focus.of(t.element(channelRow('text'))).hasFocus ||
            Focus.of(t.element(channelRow('voice'))).hasFocus,
        isTrue,
      );
      expect(state.selectedChannel, text);
      expect(state.voiceChannel, isNull);
    },
  );

  testWidgets('a changed revision or permission rejects an old command', (
    t,
  ) async {
    final state = await mountNavigation(t, manage: true);
    Focus.of(t.element(channelRow('text'))).requestFocus();
    await t.pumpAndSettle();
    await t.sendKeyEvent(LogicalKeyboardKey.contextMenu);
    await t.pumpAndSettle();
    expect(find.text('Архивировать…'), findsOneWidget);
    await t.sendKeyEvent(LogicalKeyboardKey.escape);
    await t.pumpAndSettle();
    expect(Focus.of(t.element(channelRow('text'))).hasFocus, isTrue);
    await t.sendKeyEvent(LogicalKeyboardKey.contextMenu);
    await t.pumpAndSettle();
    state.topology = const ChannelTopology(revision: 2, categories: [category]);
    await t.tap(find.text('Архивировать…'));
    await t.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
    await rightClick(t, 'Team');
    await t.tap(find.text('Закрыть…'));
    await t.pumpAndSettle();
    expect(find.byType(AlertDialog), findsOneWidget);
    state.permissions.snapshot = null;
    state.session.changed();
    await t.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
    expect(state.selectedChannel, text);
  });
}
