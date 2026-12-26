part of 'desktop_picker_test.dart';

void desktopControls() {
  final start = find.byKey(const ValueKey('start-screen-share'));
  final audio = find.byKey(const ValueKey('capture-screen-audio'));
  const desktop = Size(1008, 720);

  testWidgets(
    'Enter selects and opens quality without starting capture',
    (tester) async {
      final native = FakeDesktopCapturer();
      addTearDown(native.close);
      var completed = false;
      await open(tester, desktop, 1, native, (result) {
        expect(result?.sourceId, 'Display');
        expect(result?.captureScreenAudio, isTrue);
        completed = true;
      });
      native.calls.single.complete([
        FakeSource('Display', rtc.SourceType.Screen),
      ]);
      await tester.pumpAndSettle();
      for (final label in [
        'Display',
        'Запросить звук источника',
        'Цель: 1080p · 30 FPS',
      ]) {
        Focus.of(tester.element(find.text(label))).requestFocus();
        await tester.pumpAndSettle();
        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pumpAndSettle();
      }
      expect(find.text('Частота кадров'), findsOneWidget);
      expect(completed, isFalse);
      await tester.tap(start);
      await tester.pumpAndSettle();
      expect(completed, isTrue);
    },
    variant: TargetPlatformVariant({
      TargetPlatform.windows,
      TargetPlatform.macOS,
    }),
  );

  testWidgets('retry, keyboard reveal, removal, late events and cancel', (
    tester,
  ) async {
    final native = FakeDesktopCapturer();
    addTearDown(native.close);
    var cancelled = false;
    await open(
      tester,
      desktop,
      1,
      native,
      (result) => cancelled = result == null,
    );
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    native.calls.single.completeError(StateError('unavailable'));
    await tester.pumpAndSettle();
    expect(tester.widget<FilledButton>(start).onPressed, isNull);
    await tester.tap(find.text('Повторить'));
    await tester.pump();
    native.calls.last.complete([]);
    await tester.pumpAndSettle();
    expect(find.text('Экраны не найдены'), findsOneWidget);
    await tester.tap(find.text('Окно'));
    await tester.pump();
    final window = FakeSource(
      'Window ${'Long name ' * 14}',
      rtc.SourceType.Window,
    );
    native.calls.last.complete([window]);
    await tester.pumpAndSettle();
    expect(find.text('Нет миниатюры'), findsOneWidget);
    Focus.of(tester.element(find.text(window.name))).requestFocus();
    await tester.pumpAndSettle();
    expect(find.text(window.name), findsNWidgets(2));
    await tester.sendKeyEvent(LogicalKeyboardKey.space);
    await tester.pumpAndSettle();
    expect(tester.widget<FilledButton>(start).onPressed, isNotNull);
    expect(find.textContaining('Размер уточняется'), findsOneWidget);
    await tester.tap(audio);
    await tester.pumpAndSettle();
    expect(tester.widget<SwitchListTile>(audio).value, isTrue);
    native.onRemoved.add(window);
    await tester.pumpAndSettle();
    expect(find.textContaining('Источник исчез'), findsOneWidget);
    native.onThumbnailChanged.add(window);
    await tester.pumpAndSettle();
    expect(find.byKey(ValueKey(window.id)), findsNothing);
    expect(tester.widget<FilledButton>(start).onPressed, isNull);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(cancelled, isTrue);
  }, variant: TargetPlatformVariant({TargetPlatform.windows}));
}
