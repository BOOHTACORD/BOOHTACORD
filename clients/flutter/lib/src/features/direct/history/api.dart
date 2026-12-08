import 'package:dm_history_transport/dm_history_transport.dart'
    as dm_history_dto;

import '../../../models.dart';
import '../../../core/http/api_failure.dart';
import '../../../core/http/transport.dart';
import 'legacy_item_guard.dart';

class DirectHistoryApi {
  DirectHistoryApi(this.transport);
  final ApiTransport transport;

  Future<List<DirectChatMessage>> directMessageHistory(String id) async {
    return (await directMessageHistoryPage(id)).messages;
  }

  Future<DirectChatMessagePage> directMessageHistoryPage(
    String id, {
    String? before,
    String? at,
  }) async {
    if (before != null && at != null) {
      throw const ApiFailure('Выберите один курсор истории.');
    }
    final data = await transport.checked(
      await transport.client.get(
        transport.uri('/direct-messages/$id/messages', {
          'before': ?before,
          'at': ?at,
          if (at != null) 'limit': '20',
        }),
        headers: await transport.headers(),
      ),
    ) as Map<String, dynamic>;
    // The installed client's guards run first, in its own evaluation order:
    // the generated decoders are checked but coercing and re-wrap failed
    // casts and parses as CheckedFromJsonException instead of the historical
    // TypeError or FormatException.
    final guarded = [
      for (final value in data['messages'] as List<dynamic>)
        guardHistoryItem(value as Map<String, dynamic>),
    ];
    final cursor = data['next_cursor'] as String?;
    final page = dm_history_dto.DirectMessageMessagePage.fromJson(
      <String, dynamic>{
        'messages': [for (final item in guarded) item.json],
        'next_cursor': cursor,
      },
    );
    final values = [
      for (var index = 0; index < guarded.length; index++)
        _historyItem(page.messages[index], guarded[index]),
    ];
    values.sort((a, b) => a.createdAt.compareTo(b.createdAt));
    return DirectChatMessagePage(messages: values, nextCursor: page.nextCursor);
  }

  DirectChatMessage _historyItem(
    dm_history_dto.DirectMessageMessageHistoryItem item,
    GuardedHistoryItem guarded,
  ) {
    final preview = item.replyPreview;
    return DirectChatMessage(
      id: item.id,
      directMessageId: item.directMessageId,
      authorId: item.authorId,
      body: item.body,
      createdAt: item.createdAt.toLocal(),
      deleted: item.deleted,
      revision: item.revision,
      clientMessageId: guarded.clientMessageId,
      mentionUserIds: guarded.mentionUserIds,
      replyToId: item.replyToId,
      replyPreview: preview == null
          ? null
          : DirectMessageReplyPreview(
              id: preview.id,
              authorId: preview.authorId,
              body: preview.body,
              deleted: preview.deleted,
            ),
      attachments: item.attachments
          .map(
            (attachment) => MessageAttachment(
              id: attachment.id,
              originalName: attachment.originalName,
              sizeBytes: attachment.byteSize,
            ),
          )
          .toList(growable: false),
      editedAt: item.editedAt?.toLocal(),
    );
  }
}
