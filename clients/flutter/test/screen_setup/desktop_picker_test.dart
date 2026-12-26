import 'package:boohtacord_desktop/src/features/screen/setup/open_dialog/footer.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;

import 'footer_layout_test.dart' show open, visibleActions;
import 'source_support.dart';

part 'desktop_controls.dart';

void main() {
  final advanced = find.byKey(const ValueKey('screen-share-advanced-quality'));
  final audio = find.byKey(const ValueKey('capture-screen-audio'));
  const desktop = Size(1008, 720);

  for (final size in [desktop, const Size(1440, 900)]) {
    for (final count in [1, 12]) {
      for (final scale in [1.0, 2.0]) {
        testWidgets(
          'summary and actions fit $size, $count sources, x$scale',
          (tester) async {
            final native = FakeDesktopCapturer();
            addTearDown(native.close);
            await open(tester, size, scale, native, (_) {});
            native.calls.single.complete([
              for (var i = 0; i < count; i++)
                FakeSource('Screen $i', rtc.SourceType.Screen),
            ]);
            await tester.pumpAndSettle();
            visibleActions(tester, size);
            final first = find.byKey(const ValueKey('Screen 0'));
            expect(first.hitTestable(), findsOneWidget);
            expect(
              tester.getRect(first).bottom,
              lessThanOrEqualTo(tester.getRect(audio).top),
            );
            expect(audio.hitTestable(), findsOneWidget);
            expect(advanced.hitTestable(), findsOneWidget);
            expect(
              tester.getRect(advanced).bottom,
              lessThanOrEqualTo(tester.getRect(find.byType(SetupFooter)).top),
            );
            final target = find.text('Цель: 1080p · 30 FPS');
            expect(
              tester.getRect(target).bottom,
              lessThan(tester.getRect(find.byType(SetupFooter)).top),
            );
            if (count == 1) {
              expect(tester.getSize(first).width, greaterThan(600));
            } else {
              final last = find.byKey(const ValueKey('Screen 11'));
              await tester.ensureVisible(last);
              await tester.pumpAndSettle();
              expect(last.hitTestable(), findsOneWidget);
              expect(advanced.hitTestable(), findsOneWidget);
            }
            await tester.tap(find.text('Отмена'));
            await tester.pumpAndSettle();
          },
          variant: TargetPlatformVariant({
            TargetPlatform.windows,
            TargetPlatform.macOS,
          }),
        );
      }
    }
  }

  desktopControls();
}
