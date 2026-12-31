import 'dart:convert';

import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/screens/screen_receiver_diagnostics.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../sender_metadata/fixtures.dart';
import 'fixtures.dart';

void main() {
  testWidgets(
    'only fresh measurements of the selected publication reach Flutter',
    (tester) async {
      final api = ApiClient();
      final dispatched = <String?>[];
      final ws = RealtimeController(
        api,
        SessionScope(),
        isReady: () => true,
        invalidatePresence: () {},
        expire: () async {},
        dispatch: (e) => dispatched.add(e.kind),
      );
      addTearDown(() {
        ws.dispose();
        api.transport.raw.close();
      });
      Widget app(int generation) => MaterialApp(
        home: Scaffold(
          body: ScreenReceiverDiagnostics(
            isLocal: false,
            track: null,
            hasAudio: true,
            selectedStreamId: 'voice-lease:$lease',
            publicationKey: 'track-$generation',
            senderTelemetry: ws.screenTelemetry,
            senderDescriptorJson: jsonEncode(
              descriptor(generation: generation),
            ),
            expectedSenderOrigin: 'https://voice.example.test',
            expectedSenderAccountId: 'account-a',
            expectedRoomId: 'room-a',
          ),
        ),
      );
      await tester.pumpWidget(app(4));
      await tester.tap(find.text('Статистика'));
      await tester.pumpAndSettle();
      ws.receive(event());
      ws.connected = true;
      for (final raw in [
        event(owner: '22222222-2222-4222-8222-222222222222'),
        event(generation: 5),
        event(session: 'old'),
        event(fps: 241),
        event(age: 15001),
        event(extra: true),
        event(window: 0),
        event(window: 10001),
        event(window: 1000, sent: 241),
        event(occurred: '2026-12-27T12:15:09.000Z'),
      ]) {
        ws.receive(raw);
      }
      await tester.pump();
      expect(find.text('Измерено у отправителя'), findsOneWidget);
      ws.receive(event(age: 14000));
      await tester.pump();
      expect(find.text('35.2 FPS'), findsOneWidget);
      expect(find.text('Захват у отправителя'), findsNothing);
      expect(find.text('Требуемый захват'), findsOneWidget);
      expect(find.text('1920 × 1080 · 60 FPS'), findsOneWidget);
      final capture = find.ancestor(
        of: find.text('Фактический захват'),
        matching: find.byType(Row),
      );
      expect(
        find.descendant(of: capture, matching: find.text('Нет данных')),
        findsOneWidget,
      );
      expect(find.text('Процессор'), findsOneWidget);
      ws.receive(event(fps: 56));
      await tester.pump(const Duration(milliseconds: 1001));
      expect(find.text('35.2 FPS'), findsNothing);
      expect(find.text('56.0 FPS'), findsNothing);
      ws.receive(
        event(
          sequence: 2,
          occurred: '2026-12-27T12:15:11Z',
          received: '2026-12-27T12:15:11Z',
          fps: 0,
        ),
      );
      await tester.pump();
      expect(find.text('0.0 FPS'), findsOneWidget);
      await tester.pumpWidget(app(5));
      expect(find.text('0.0 FPS'), findsNothing);
      ws.receive(event(generation: 5));
      await tester.pump();
      expect(find.text('35.2 FPS'), findsOneWidget);
      ws.receive(
        event(
          generation: 5,
          captured: 42.3,
          sent: 0,
          window: 1000,
          sequence: 2,
          occurred: '2026-12-27T12:15:12Z',
          received: '2026-12-27T12:15:12Z',
        ),
      );
      await tester.pump();
      expect(find.text('1920 × 1080 · 42,3 FPS'), findsOneWidget);
      expect(find.text('Кодируется'), findsOneWidget);
      expect(find.text('Отправлено'), findsOneWidget);
      expect(find.text('0.0 FPS'), findsOneWidget);
      expect(find.text('1000 мс'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 10001));
      expect(find.text('1920 × 1080 · 42,3 FPS'), findsNothing);
      expect(find.text('0.0 FPS'), findsNothing);
      ws.receive(
        event(
          generation: 5,
          sequence: 3,
          occurred: '2026-12-27T12:15:13Z',
          received: '2026-12-27T12:15:13Z',
        ),
      );
      await tester.pump();
      expect(find.text('35.2 FPS'), findsOneWidget);
      await ws.close();
      await tester.pump();
      expect(find.text('35.2 FPS'), findsNothing);
      expect(dispatched, isEmpty);
    },
  );
}
