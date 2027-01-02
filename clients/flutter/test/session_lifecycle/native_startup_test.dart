import 'dart:async';
import 'dart:io';

import 'package:boohtacord_desktop/main.dart' as app;
import 'package:boohtacord_desktop/src/features/session/startup/widgets.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;
import 'package:boohtacord_desktop/src/features/session/startup/native_startup.dart';

import '../uiux_2026/capture_support.dart';

void main() {
  setUpAll(loadUiuxVisualCaptureFonts);
  for (final stage in ['normal', 'rtc', 'window', 'updates', 'telemetry']) {
    testWidgets('$stage keeps a single active application', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);
      final delayed = Completer<void>();
      var attempts = 0, subscriptions = 0, telemetry = 0, updateRequests = 0;
      const channel = MethodChannel('FlutterWebRTC.Method');
      final messenger = tester.binding.defaultBinaryMessenger;
      rtc.WebRTC.initialized = false;
      messenger.setMockMethodCallHandler(channel, (call) async {
        expect(call.method, 'initialize');
        expect(
          call.arguments['options']['androidUseHardwareNoiseSuppression'],
          isFalse,
        );
        if (attempts == 1) await delayed.future;
        return null;
      });
      addTearDown(() {
        messenger.setMockMethodCallHandler(channel, null);
        rtc.WebRTC.initialized = false;
      });
      await tester.pumpWidget(
        NativeStartup(
          platform: (current) async {
            attempts++;
            if (stage == 'rtc') await app.initializeAndroidWebRtc();
            if (stage == 'window' && attempts == 1) await delayed.future;
          },
          prepare: (current) async {
            updateRequests++;
            final attempt = attempts;
            if (stage == 'updates' && attempt == 1) await delayed.future;
            return () {
              subscriptions++;
              return MaterialApp(home: Text('ready $attempt'));
            };
          },
          telemetry: () async {
            telemetry++;
            if (stage == 'telemetry') await delayed.future;
          },
        ),
      );
      await tester.pump();
      await tester.pump();
      final retry = ['rtc', 'window', 'updates'].contains(stage);
      if (retry) {
        expect(find.byType(LoadingScreen), findsOneWidget);
        await tester.pump(const Duration(seconds: 14));
        expect(find.text('Повторить запуск'), findsNothing);
        await tester.pump(const Duration(seconds: 1));
        await tester.pump();
        expect(subscriptions, 0);
        if (stage == 'rtc') {
          await captureUiuxBoundary(
            tester,
            find.byType(RepaintBoundary).first,
            fileName: 'startup-retry.png',
            pixelRatio: 1,
          );
        }
        await tester.tap(find.text('Повторить запуск'));
        await tester.pump();
        await tester.pump();
      }
      final ready = find.text(retry ? 'ready 2' : 'ready 1');
      expect(ready, findsOneWidget);
      delayed.complete();
      await tester.pump();
      expect(ready, findsOneWidget);
      expect(subscriptions, 1);
      expect(telemetry, 1);
      expect(updateRequests, stage == 'updates' ? 2 : 1);
      if (stage == 'rtc') expect(rtc.WebRTC.initialized, isTrue);
    });
  }

  if (Platform.isWindows || Platform.isMacOS) {
    testWidgets('main renders before the desktop channel returns', (
      tester,
    ) async {
      const channel = MethodChannel('window_manager');
      final messenger = tester.binding.defaultBinaryMessenger;
      final stuck = Completer<void>();
      messenger.setMockMethodCallHandler(channel, (_) => stuck.future);
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      unawaited(app.main());
      await tester.pump();
      await tester.pump();
      expect(find.byType(LoadingScreen), findsOneWidget);
      await tester.pump(const Duration(seconds: 15));
      await tester.pump();
      expect(find.text('Повторить запуск'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }
}
