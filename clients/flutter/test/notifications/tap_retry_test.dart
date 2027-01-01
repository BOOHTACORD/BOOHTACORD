import 'dart:async';

import 'package:boohtacord_desktop/src/features/notifications/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/notifications/remote_lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/notifications/remote_payload/envelope.dart';
import 'package:boohtacord_desktop/src/features/notifications/server_preferences/client.dart';
import 'package:boohtacord_desktop/src/features/notifications/settings/notice.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../uiux_2026/capture_support.dart';
import 'mobile_fakes.dart';
import 'tap_api.dart';

void main() {
  setUpAll(loadUiuxVisualCaptureFonts);
  late RemoteNotificationController owner;
  late TapApi api;
  late NotificationEnvelope tap;
  late int opens;
  setUp(() {
    opens = 0;
    api = TapApi();
    tap = tapAt(DateTime.now().toUtc());
    owner =
        RemoteNotificationController(
            api.transport,
            NotificationController(),
            driver: FakePushDriver(),
          )
          ..api = api
          ..account = api.account
          ..capability = testCapability
          ..binding = {'id': tap.bindingRef, 'generation': tap.generation}
          ..pendingTap = tap
          ..navigate = (target) async {
            opens++;
            owner.canNavigate = () => false;
          };
    addTearDown(() {
      owner.dispose();
      api.transport.client.close();
    });
  });
  testWidgets('a timed-out tap can be retried once from the notice', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 180);
    addTearDown(tester.view.reset);
    api.failure = TimeoutException('network');
    await owner.openPending();
    expect(owner.pendingTap, same(tap));
    expect(owner.handledTaps, isEmpty);
    final key = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: key,
        child: MaterialApp(
          theme: guildTheme(),
          debugShowCheckedModeBanner: false,
          home: Scaffold(body: RemoteNotificationNotice(controller: owner)),
        ),
      ),
    );
    expect(find.textContaining('соединение'), findsOneWidget);
    await captureUiuxBoundary(
      tester,
      find.byKey(key),
      fileName: 'notification-retry.png',
      pixelRatio: 1,
    );
    api.failure = null;
    await tester.tap(find.text('Повторить'));
    final duplicate = owner.openPending();
    expect(api.requests, 2);
    api.result.complete({'version': 1});
    await duplicate;
    await tester.pumpAndSettle();
    expect(find.text('Повторить'), findsNothing);
    owner.pendingTap = tap;
    await owner.openPending();
    expect(api.requests, 2);
    expect(opens, 1);
  });
  test('expired retry never reaches the API', () async {
    owner.pendingTap = tapAt(
      DateTime.now().toUtc().subtract(const Duration(hours: 2)),
    );
    await owner.openPending();
    expect(api.requests, 0);
    expect(owner.pendingTap, isNull);
    expect(owner.retryTap, isFalse);
  });
  for (final change in ['logout', 'binding', 'edit', 'denied']) {
    test('tap is fenced on $change', () async {
      if (change == 'denied') {
        api.failure = const NotificationPreferenceError(404);
      }
      final opening = owner.openPending();
      if (change == 'logout') await owner.stop();
      if (change == 'binding') owner.binding!['generation'] = 2;
      if (change == 'edit') owner.canNavigate = () => false;
      api.result.complete({'version': 1});
      await opening;
      expect(opens, 0);
      if (change == 'edit') {
        expect(owner.pendingTap, same(tap));
        owner.canNavigate = () => true;
        await owner.openPending();
        expect(opens, 1);
      } else {
        expect(owner.pendingTap, isNull);
      }
    });
  }
}
