import 'dart:convert';

import 'package:boohtacord_desktop/src/core/http/api_failure.dart';
import 'package:boohtacord_desktop/src/core/http/transport.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/event.dart';
import 'package:boohtacord_desktop/src/features/realtime/social_hints/hints.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/text_pins/component.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets('pin refresh failure hides stale data and still rejects sync', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({});
    const channel = '11111111-1111-4111-8111-111111111111';
    const message = '22222222-2222-4222-8222-222222222222';
    const event = RealtimeEvent('event', 'message.pins_updated', {
      'channel_id': channel,
      'message_id': message,
    });
    var status = 200;
    var requests = 0;
    final transport = ApiTransport(
      client: MockClient((_) async {
        requests++;
        if (status != 200) return http.Response('', status);
        return http.Response(
          jsonEncode({
            'can_manage': requests == 1,
            'pins': [
              if (requests == 1)
                {
                  'message_id': message,
                  'author_id': '33333333-3333-4333-8333-333333333333',
                  'preview': 'sample pin',
                  'pinned_at': '2026-10-09T12:01:00Z',
                  'message_created_at': '2026-10-09T12:00:00Z',
                },
            ],
          }),
          200,
        );
      }),
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: TextPinsPanel(
            transport: transport,
            channel: channel,
            onOpen: (_) {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('sample pin'), findsOneWidget);
    final hints = SocialHints.forTransport(transport);
    status = 403;
    await expectLater(hints.receiveAsync(event), throwsA(isA<ApiFailure>()));
    await tester.pumpAndSettle();
    expect(find.text('sample pin'), findsNothing);
    expect(find.text('Снять закрепление'), findsNothing);
    expect(find.text('Закреплений пока нет.'), findsNothing);
    expect(find.textContaining('403'), findsOneWidget);

    status = 503;
    hints.receive(event);
    await tester.pumpAndSettle();
    expect(find.text('Закреплений пока нет.'), findsNothing);
    expect(
      find.textContaining('Не удалось загрузить закрепления'),
      findsOneWidget,
    );
    status = 200;
    await tester.tap(find.text('Обновить закрепления'));
    await tester.pumpAndSettle();
    expect(requests, 4);
    expect(find.textContaining('Не удалось загрузить'), findsNothing);
    expect(find.text('Закреплений пока нет.'), findsOneWidget);
  });
}
