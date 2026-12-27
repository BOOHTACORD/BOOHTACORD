import 'package:boohtacord_desktop/src/services/screen_share_quality.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:boohtacord_desktop/src/widgets/screen_share_setup_dialog.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../uiux_2026/capture_support.dart';

void main() {
  testWidgets(
    'a partially visible mode clears the fixed footer when selected',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 590);
      addTearDown(tester.view.reset);
      await loadUiuxVisualCaptureFonts();
      await tester.pumpWidget(
        MaterialApp(
          theme: guildTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => ScreenShareSetupDialog.show(
                  context,
                  initialQuality: const ScreenShareQuality(
                    resolution: 1080,
                    frameRate: 60,
                  ),
                  allowSourceSelection: false,
                  updating: true,
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      final text = find.byKey(const ValueKey('screen-content-text'));
      final scroll = Scrollable.of(tester.element(text));
      final viewport = tester.getRect(find.byWidget(scroll.widget));
      final chip = tester.getRect(text);
      scroll.position.jumpTo(
        scroll.position.pixels + chip.center.dy + 6 - viewport.bottom,
      );
      await tester.pumpAndSettle();
      expect(tester.getRect(text).bottom, greaterThan(viewport.bottom));
      await tester.tap(text);
      await tester.pumpAndSettle();
      expect(tester.widget<ChoiceChip>(text).selected, isTrue);
      expect(tester.getRect(text).bottom, lessThanOrEqualTo(viewport.bottom));
      for (final label in ['1080p', '60 FPS']) {
        final caption = tester.element(find.text(label));
        expect(
          DefaultTextStyle.of(caption).style.fontFamily,
          GcTypography.fontFamily,
        );
      }
      expect(
        find.byKey(const ValueKey('start-screen-share')).hitTestable(),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    },
    variant: TargetPlatformVariant({TargetPlatform.iOS}),
  );
}
