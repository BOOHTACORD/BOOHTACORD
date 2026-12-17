import 'package:boohtacord_desktop/src/services/screen_share_quality.dart';
import 'package:boohtacord_desktop/src/widgets/screen_share_setup_dialog.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;

import 'source_support.dart';

void main() {
  testWidgets('a selected Windows window without a thumbnail can start', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1440, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final capturer = FakeDesktopCapturer();
    addTearDown(capturer.close);
    ScreenShareSetupSelection? result;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () async {
                result = await ScreenShareSetupDialog.show(
                  context,
                  initialQuality: ScreenShareQuality.desktopDefault,
                  allowSourceSelection: true,
                  capturer: capturer,
                );
              },
              child: const Text('Открыть'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Открыть'));
    await tester.pump(const Duration(milliseconds: 400));
    capturer.calls.single.complete([]);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Окно'));
    await tester.pump();
    final window = FakeSource('QA Window', rtc.SourceType.Window);
    capturer.calls.last.complete([window]);
    await tester.pumpAndSettle();

    final start = find.byKey(const ValueKey('start-screen-share'));
    expect(tester.widget<FilledButton>(start).onPressed, isNull);
    await tester.tap(find.text('QA Window'));
    await tester.pumpAndSettle();
    expect(window.thumbnail, isNull);
    expect(tester.widget<FilledButton>(start).onPressed, isNotNull);
    await tester.tap(start);
    await tester.pumpAndSettle();
    expect(result?.sourceId, window.id);
    expect(result?.sourceDimensions, isNull);
    expect(result?.quality, ScreenShareQuality.desktopDefault);
    expect(tester.takeException(), isNull);
  }, variant: TargetPlatformVariant({TargetPlatform.windows}));
}
