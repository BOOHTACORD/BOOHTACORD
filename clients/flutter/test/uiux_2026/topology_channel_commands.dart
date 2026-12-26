part of 'dialog_visual_capture_test.dart';

Future<void> _channelCommands(
  CaptureScenario flow,
  AppState state,
  _TopologyApi api,
) async {
  final tester = flow.tester;
  final mouse = await tester.createGesture(kind: PointerDeviceKind.mouse);
  await mouse.addPointer();
  addTearDown(mouse.removePointer);
  Future<void> finishFeedback() async {
    final snack = tester.widget<SnackBar>(find.byType(SnackBar));
    await tester.pump(snack.duration);
    await tester.pumpAndSettle();
    expect(find.byType(SnackBar), findsNothing);
  }

  for (final channel in [_text, _voice]) {
    final text = channel.kind == ChannelKind.text;
    final command = text ? 'Архивировать' : 'Закрыть';
    final menu = find.byKey(ValueKey('topology-object-menu:${channel.id}'));
    final row = find.byKey(ValueKey('workspace-channel-row:${channel.id}'));
    Future<void> open({bool capture = false}) async {
      await mouse.moveTo(tester.getCenter(row));
      await tester.pumpAndSettle();
      await flow.tap(menu, CaptureStep.openMenu);
      await tester.pumpAndSettle();
      final item = find.text('$command…');
      if (capture) {
        await flow.checkpoint(
          'flutter-topology-${channel.id}-menu',
          'menu',
          () => item.evaluate().length == 1,
        );
      }
      await flow.tap(
        item,
        text ? CaptureStep.selectArchive : CaptureStep.selectClose,
      );
      await tester.pumpAndSettle();
      expect(find.text('$command «${channel.name}»?'), findsOneWidget);
    }

    final before = api.calls.length;
    await open(capture: true);
    final cancel = find.widgetWithText(FilledButton, 'Отмена');
    final cancelNode = tester.getSemantics(cancel);
    expect(cancelNode.label, 'Отмена');
    expect(Focus.of(tester.element(find.text('Отмена'))).hasFocus, isTrue);
    flow.record(CaptureStep.verifyFocus);
    await flow.checkpoint(
      text
          ? 'flutter-topology-archive'
          : 'flutter-topology-destructive-desktop-1440x900@2x',
      'confirmation',
      () => find.widgetWithText(FilledButton, command).evaluate().length == 1,
    );
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    flow.record(CaptureStep.pressEnter);
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
    expect(api.calls, hasLength(before));
    flow.record(CaptureStep.verifyNoMutation);
    await open();
    api.revision++;
    state.topology = await api.topology();
    state.session.changed();
    flow.record(CaptureStep.changeTarget);
    await tester.pumpAndSettle();
    expect(api.calls, hasLength(before));
    flow.record(CaptureStep.verifyNoMutation);
    await flow.checkpoint(
      'flutter-topology-${channel.id}-stale',
      'stale',
      () =>
          find.byType(AlertDialog).evaluate().isEmpty &&
          api.calls.length == before &&
          find.textContaining('Структура изменилась').evaluate().isNotEmpty,
    );
    await finishFeedback();
    await open();
    await flow.tap(
      find.widgetWithText(FilledButton, command),
      CaptureStep.confirm,
    );
    await tester.pumpAndSettle();
    expect(api.calls, hasLength(before + 1));
    expect(api.calls.last, text ? 'archive' : 'close');
    flow.record(CaptureStep.verifyMutation);
    await flow.checkpoint(
      'flutter-topology-${channel.id}-accepted',
      'accepted',
      () =>
          find.byType(AlertDialog).evaluate().isEmpty &&
          api.calls.length == before + 1 &&
          find
              .text(text ? 'Изменение выполнено.' : 'Закрытие канала принято.')
              .evaluate()
              .isNotEmpty,
    );
    await finishFeedback();
  }
}
