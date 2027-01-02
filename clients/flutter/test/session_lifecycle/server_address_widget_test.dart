import 'dart:async';

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/screens/auth_screen.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'server_address_storage.dart';

void main() {
  for (final failure in [Fault.refused, Fault.write, Fault.deleteA]) {
    testWidgets(
      'failed ${failure.name} keeps edited address for an explicit retry',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(390, 844);
        addTearDown(tester.view.reset);
        const audio = MethodChannel('boohtacord/audio_devices');
        final messenger =
            TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
        messenger.setMockMethodCallHandler(audio, (_) async => null);
        addTearDown(() => messenger.setMockMethodCallHandler(audio, null));
        final prefs = AddressStorage();
        await prefs.start(failure);
        final app = AppState(prefs.api)..phase = AppPhase.signedOut;
        addTearDown(app.dispose);
        app.guildProfile.name = 'Test guild';
        await tester.pumpWidget(
          MaterialApp(
            theme: guildTheme(),
            home: AnimatedBuilder(
              animation: app,
              builder: (_, _) => AuthScreen(state: app),
            ),
          ),
        );
        await tester.ensureVisible(find.text(first));
        await tester.tap(find.text(first));
        await tester.pumpAndSettle();
        final field = find.descendant(
          of: find.byType(AlertDialog),
          matching: find.byType(TextField),
        );
        final save = find.text('Сохранить');
        await tester.enterText(field, 'http://b.invalid');
        await tester.tap(save);
        await tester.pumpAndSettle();
        expect(find.textContaining('Укажите HTTPS-адрес'), findsOneWidget);
        expect(prefs.stores, 0);
        expect(app.guildProfile.name, 'Test guild');
        await tester.enterText(field, 'https://b.invalid');
        await tester.tap(save);
        await tester.pumpAndSettle();
        expect(
          find.textContaining('Не удалось сохранить адрес'),
          findsOneWidget,
        );
        expect(
          tester.widget<TextField>(field).controller!.text,
          'https://b.invalid',
        );
        expect(app.serverUrl, first);
        final previous = prefs.stores;
        prefs.fault = Fault.none;
        prefs.barrier = Completer<void>();
        await tester.tap(save);
        await tester.pumpAndSettle();
        expect(app.serverUrl, first);
        expect(tester.widget<TextField>(field).enabled, isFalse);
        await tester.sendKeyEvent(LogicalKeyboardKey.escape);
        await tester.pump();
        expect(find.byType(AlertDialog), findsOneWidget);
        prefs.barrier!.complete();
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 1));
        expect(find.byType(AlertDialog), findsNothing);
        expect(find.text(second), findsOneWidget);
        expect(await prefs.restart(), second);
        expect(prefs.stores, previous + 1);
        expect(tester.takeException(), isNull);
      },
    );
  }
}
