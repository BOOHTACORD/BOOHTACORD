part of 'dialog_visual_capture_test.dart';

Future<void> _createText(CaptureScenario flow, _TopologyApi api) async {
  final tester = flow.tester;
  final create = find.widgetWithText(FilledButton, 'Создать');
  final opener = find.byType(TopologyCreateButton);
  await tester.sendKeyEvent(LogicalKeyboardKey.tab);
  await tester.pumpAndSettle();
  final focus = FocusManager.instance.primaryFocus!;
  expect(Focus.of(tester.element(find.byIcon(Icons.add))).hasFocus, isTrue);
  await tester.sendKeyEvent(LogicalKeyboardKey.enter);
  flow.record(CaptureStep.createText);
  await tester.pumpAndSettle();
  await flow.checkpoint(
    'flutter-topology-create-desktop-1440x900@2x',
    'ready',
    () =>
        create.evaluate().length == 1 &&
        find.text('Текстовый канал').evaluate().isNotEmpty,
  );
  await flow.tap(find.text('Отмена'), CaptureStep.cancel);
  await tester.pumpAndSettle();
  expect(api.calls, isEmpty);
  expect(focus.hasFocus, isTrue);
  flow.record(CaptureStep.verifyFocus);
  flow.record(CaptureStep.verifyNoMutation);
  await flow.tap(opener, CaptureStep.createText);
  await tester.pumpAndSettle();
  await tester.enterText(find.byType(TextField), 'Новый канал');
  flow.record(CaptureStep.enterFixtureName);
  await flow.tap(create, CaptureStep.confirm);
  await tester.sendKeyEvent(LogicalKeyboardKey.enter);
  expect(tester.widget<FilledButton>(create).onPressed, isNull);
  expect(api.calls, ['create']);
  flow.record(CaptureStep.verifyDisabled);
  await flow.checkpoint(
    'flutter-topology-create-busy',
    'busy',
    () =>
        !api.release.isCompleted &&
        tester.widget<FilledButton>(create).onPressed == null,
  );
  api.release.complete();
  flow.record(CaptureStep.releaseResponse);
  await tester.pumpAndSettle();
  expect(find.byType(AlertDialog), findsNothing);
  expect(api.calls, ['create']);
  flow.record(CaptureStep.verifyMutation);
}
