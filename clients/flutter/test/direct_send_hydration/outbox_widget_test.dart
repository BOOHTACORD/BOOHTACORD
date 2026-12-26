import 'dart:async';

import 'package:boohtacord_desktop/src/features/conversation/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/direct_conversation/component.dart';
import 'package:boohtacord_desktop/src/services/composer_draft_memory.dart';
import 'package:boohtacord_desktop/src/widgets/message_attachment_composer.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import 'fixture.dart';

Future<void> mountConversation(WidgetTester tester, SendFixture f) =>
    tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AnimatedBuilder(
            animation: f.state,
            builder: (_, _) =>
                WorkspaceDirectConversation(state: f.state, conversation: pair),
          ),
        ),
      ),
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));
  testWidgets('outbox retry preserves even an identical new draft', (
    tester,
  ) async {
    final f = SendFixture()
      ..postGate = Completer<http.Response>()
      ..historyError = const ApiFailure('offline', status: 503);
    addTearDown(f.dispose);
    final first = f.state.sendDirect('again');
    await tester.pump();
    f.postGate!.complete(f.response({'error': 'offline'}, 503));
    await tester.pump();
    expect(await first, isFalse);
    f.historyError = null;
    await mountConversation(tester, f);
    final field = find.byType(TextField);
    await tester.enterText(field, 'again');
    await tester.tap(find.text('Повторить отправку'));
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(field).controller!.text, 'again');
    expect(f.state.directMessageHistory.single.sendStatus, isNull);
    expect(f.posts, 1);
    expect(f.receipts, 2);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets(
    'outbox leaves the DM field and uploads usable while delivery waits',
    (tester) async {
      final f = SendFixture()..postGate = Completer<http.Response>();
      addTearDown(f.dispose);
      await mountConversation(tester, f);
      final field = find.byType(TextField);
      final input = tester.widget<TextField>(field);
      final controller = input.controller!;
      await tester.enterText(field, 'first');
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pump(const Duration(seconds: 6));
      expect(controller.text, isEmpty);
      expect(input.focusNode!.hasFocus, isTrue);
      expect(f.posts, 1);
      await tester.enterText(field, 'first');
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(f.posts, 1);
      expect(find.text('В очереди'), findsOneWidget);
      expect(
        f.state.directMessageHistory.map((m) => m.clientMessageId).toSet(),
        hasLength(2),
      );
      await tester.enterText(field, 'third');
      tester
          .widget<MessageAttachmentComposer>(
            find.byType(MessageAttachmentComposer),
          )
          .onChanged([f.file]);
      await tester.pump();
      f.postGate!.complete(f.response({'error': 'denied'}, 403));
      await tester.pumpAndSettle();
      expect(controller.text, 'third');
      final draft = ComposerDraftMemory.load<DirectChatMessage>(
        'owner',
        ComposerDraftKind.directMessage,
        pair.id,
      );
      expect(draft!.body, 'third');
      expect(draft.attachments.single.id, f.file.id);
      expect(f.posts, 1);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}
