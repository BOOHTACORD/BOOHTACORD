import 'dart:convert';
import 'dart:io';

import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({
      'boohtacord_session_cookie:https://v.bootybay.ru:443':
          'session=test-session',
    });
  });

  final corpus = jsonDecode(
    utf8.decode(
      File('../../contracts/direct-message-history.fixtures.json')
          .readAsBytesSync(),
    ),
  ) as Map<String, dynamic>;

  for (final rawCase in corpus['cases'] as List<dynamic>) {
    final testCase = rawCase as Map<String, dynamic>;
    final name = testCase['name'] as String;
    final payload = testCase['payload'] as Map<String, dynamic>;
    final flutterExpect =
        (testCase['expect'] as Map<String, dynamic>)['flutter'] as String;

    test('$name: flutter $flutterExpect', () async {
      final api = ApiClient(
        client: MockClient(
          (value) async => http.Response.bytes(
            utf8.encode(jsonEncode(payload)),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          ),
        ),
      );
      if (flutterExpect == 'reject') {
        // Pin the reject cause per negative row instead of throwsA(anything):
        // TypeError for a wrong shape or representation (failed casts),
        // FormatException for date parsing or attachment limits. A row without
        // an explicit category fails here so a new negative case cannot hide
        // its cause.
        final category = testCase['flutter_reject_category'] as String?;
        if (category == 'TypeError') {
          await expectLater(
            api.directMessageHistoryPage('dm-1'),
            throwsA(isA<TypeError>()),
          );
        } else if (category == 'FormatException') {
          await expectLater(
            api.directMessageHistoryPage('dm-1'),
            throwsA(isA<FormatException>()),
          );
        } else {
          fail('negative row $name lacks a flutter_reject_category');
        }
        return;
      }
      final page = await api.directMessageHistoryPage('dm-1');
      final sources = payload['messages'] as List<dynamic>;
      expect(page.messages, hasLength(sources.length));
      for (var index = 0; index < sources.length; index++) {
        final source = sources[index] as Map<String, dynamic>;
        final message = page.messages[index];
        expect(message.id, source['id']);
        expect(message.directMessageId, source['direct_message_id']);
        expect(message.authorId, source['author_id']);
        expect(message.clientMessageId, source['client_message_id']);
        expect(message.body, source['body'] ?? '');
        expect(
          message.createdAt,
          DateTime.parse(source['created_at'] as String).toLocal(),
        );
        expect(message.revision, source['revision']);
        expect(message.deleted, source['deleted'] ?? false);
        expect(
          message.mentionUserIds,
          (source['mention_user_ids'] as List<dynamic>? ?? const <dynamic>[])
              .cast<String>(),
        );
        expect(message.replyToId, source['reply_to_id']);
        final preview = source['reply_preview'] as Map<String, dynamic>?;
        if (preview == null) {
          expect(message.replyPreview, isNull);
        } else {
          expect(message.replyPreview!.id, preview['id']);
          expect(message.replyPreview!.authorId, preview['author_id']);
          expect(message.replyPreview!.body, preview['body']);
          expect(message.replyPreview!.deleted, preview['deleted']);
        }
        final attachments =
            source['attachments'] as List<dynamic>? ?? const <dynamic>[];
        expect(
          message.attachments.map((item) => item.id),
          attachments.map((item) => (item as Map<String, dynamic>)['id']),
        );
        expect(
          message.attachments.map((item) => item.originalName),
          attachments.map(
            (item) => (item as Map<String, dynamic>)['original_name'],
          ),
        );
        expect(
          message.attachments.map((item) => item.sizeBytes),
          attachments.map(
            (item) => (item as Map<String, dynamic>)['byte_size'],
          ),
        );
        final editedAt = source['edited_at'] as String?;
        expect(
          message.editedAt,
          editedAt == null ? null : DateTime.parse(editedAt).toLocal(),
        );
      }
      expect(page.nextCursor, payload['next_cursor']);
    });
  }
}
