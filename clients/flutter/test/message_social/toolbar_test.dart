import 'dart:convert';

import 'package:boohtacord_desktop/src/core/http/transport.dart';
import 'package:boohtacord_desktop/src/features/realtime/social_hints/hints.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/message_action_menu/popup_button.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/message_social/component.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

const channel = '11111111-1111-4111-8111-111111111111';
const message = '22222222-2222-4222-8222-222222222222';

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));
  for (final direct in [true, false]) {
    testWidgets('one toolbar and social owner for direct=$direct', (
      tester,
    ) async {
      var reads = 0, replies = 0;
      final transport = ApiTransport(
        client: MockClient((request) async {
          reads++;
          return http.Response(
            jsonEncode({
              'reactions': [
                {
                  'message_id': message,
                  'emoji': '👍',
                  'count': 2,
                  'mine': true,
                },
              ],
              'can_pin': !direct,
            }),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }),
      );
      final history = ScrollController(initialScrollOffset: 600);
      addTearDown(history.dispose);
      Widget row(double width, {int revision = 1}) => MaterialApp(
        theme: ThemeData(platform: TargetPlatform.windows),
        home: Scaffold(
          body: SingleChildScrollView(
            controller: history,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SizedBox(height: 720),
                SizedBox(
                  width: width,
                  child: MessageSocialControls(
                    transport: transport,
                    conversation: channel,
                    message: message,
                    direct: direct,
                    revision: revision,
                    onReply: () => replies++,
                    menu: WorkspaceMessageActionPopupButton(
                      mobile: false,
                      items: const [
                        PopupMenuItem(value: 'reply', child: Text('Ответить')),
                      ],
                      onSelected: (_) => replies++,
                    ),
                    child: const Text('Body'),
                  ),
                ),
                const SizedBox(height: 1400),
              ],
            ),
          ),
        ),
      );
      await tester.pumpWidget(row(600));
      await tester.pumpAndSettle();
      final body = find.text('Body');
      final trigger = find.byTooltip('Действия с сообщением');
      final picker = find.byTooltip('Добавить реакцию');
      final before = tester.getRect(body);
      expect(find.text('👍 2'), findsOneWidget);
      expect(find.text('😂'), findsNothing);
      expect(picker.hitTestable(), findsNothing);
      final pointer = await tester.createGesture(kind: PointerDeviceKind.mouse);
      await pointer.addPointer(location: tester.getCenter(body));
      await tester.pumpAndSettle();
      expect(tester.getRect(body), before);
      await tester.tap(find.byTooltip('Ответить'));
      expect(replies, 1);
      await tester.tap(picker);
      await tester.pumpAndSettle();
      await pointer.moveTo(const Offset(700, 500));
      await tester.pumpAndSettle();
      expect(find.text('😂'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(find.text('😂'), findsNothing);
      expect(
        FocusManager.instance.primaryFocus?.debugLabel,
        'message-reaction-trigger',
      );
      await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
      await tester.sendKeyEvent(LogicalKeyboardKey.f10);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
      await tester.pumpAndSettle();
      expect(find.text('Добавить реакцию'), findsOneWidget);
      expect(
        find.text('Закрепить сообщение'),
        direct ? findsNothing : findsOneWidget,
      );
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(trigger.hitTestable(), findsOneWidget);
      for (final key in [LogicalKeyboardKey.enter, LogicalKeyboardKey.space]) {
        await tester.sendKeyEvent(key);
        await tester.pumpAndSettle();
        expect(find.text('Добавить реакцию'), findsOneWidget);
        await tester.sendKeyEvent(LogicalKeyboardKey.escape);
        await tester.pumpAndSettle();
        expect(tester.getRect(body), before);
        expect(history.offset, 600);
      }
      await tester.sendKeyEvent(LogicalKeyboardKey.contextMenu);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Добавить реакцию'));
      await tester.pumpAndSettle();
      expect(find.text('😂'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(find.text('Добавить реакцию'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(history.offset, 600);
      await tester.pumpWidget(row(280));
      await tester.pumpAndSettle();
      expect(picker, findsNothing);
      expect(trigger.hitTestable(), findsOneWidget);
      await tester.tap(
        body,
        buttons: kSecondaryMouseButton,
        kind: PointerDeviceKind.mouse,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ответить'));
      await tester.pumpAndSettle();
      expect(replies, 2);
      await tester.tap(trigger);
      await tester.pumpAndSettle();
      await tester.pumpWidget(row(280, revision: 2));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ответить'));
      await tester.pumpAndSettle();
      expect(
        replies,
        2,
        reason: 'Menu from revision one must not act on revision two',
      );
      expect(reads, 1);
      expect(SocialHints.forTransport(transport).observerCount, 1);
      await tester.pumpWidget(const SizedBox.shrink());
      expect(SocialHints.forTransport(transport).observerCount, 0);
    });
  }
}
