// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'direct_message_message_history_item.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

DirectMessageMessageHistoryItem _$DirectMessageMessageHistoryItemFromJson(
  Map<String, dynamic> json,
) => $checkedCreate(
  'DirectMessageMessageHistoryItem',
  json,
  ($checkedConvert) {
    $checkKeys(
      json,
      requiredKeys: const [
        'id',
        'direct_message_id',
        'author_id',
        'client_message_id',
        'body',
        'created_at',
        'revision',
        'deleted',
        'attachments',
        'mention_user_ids',
      ],
    );
    final val = DirectMessageMessageHistoryItem(
      id: $checkedConvert('id', (v) => v as String),
      directMessageId: $checkedConvert('direct_message_id', (v) => v as String),
      authorId: $checkedConvert('author_id', (v) => v as String),
      clientMessageId: $checkedConvert('client_message_id', (v) => v as String),
      body: $checkedConvert('body', (v) => v as String),
      replyToId: $checkedConvert('reply_to_id', (v) => v as String?),
      replyPreview: $checkedConvert(
        'reply_preview',
        (v) => v == null
            ? null
            : DirectMessageReplyPreview.fromJson(v as Map<String, dynamic>),
      ),
      createdAt: $checkedConvert(
        'created_at',
        (v) => DateTime.parse(v as String),
      ),
      editedAt: $checkedConvert(
        'edited_at',
        (v) => v == null ? null : DateTime.parse(v as String),
      ),
      revision: $checkedConvert('revision', (v) => (v as num).toInt()),
      deleted: $checkedConvert('deleted', (v) => v as bool),
      attachments: $checkedConvert(
        'attachments',
        (v) => (v as List<dynamic>)
            .map(
              (e) => TextMessageAttachment.fromJson(e as Map<String, dynamic>),
            )
            .toList(),
      ),
      mentionUserIds: $checkedConvert(
        'mention_user_ids',
        (v) => (v as List<dynamic>).map((e) => e as String).toSet(),
      ),
    );
    return val;
  },
  fieldKeyMap: const {
    'directMessageId': 'direct_message_id',
    'authorId': 'author_id',
    'clientMessageId': 'client_message_id',
    'replyToId': 'reply_to_id',
    'replyPreview': 'reply_preview',
    'createdAt': 'created_at',
    'editedAt': 'edited_at',
    'mentionUserIds': 'mention_user_ids',
  },
);

Map<String, dynamic> _$DirectMessageMessageHistoryItemToJson(
  DirectMessageMessageHistoryItem instance,
) => <String, dynamic>{
  'id': instance.id,
  'direct_message_id': instance.directMessageId,
  'author_id': instance.authorId,
  'client_message_id': instance.clientMessageId,
  'body': instance.body,
  'reply_to_id': ?instance.replyToId,
  'reply_preview': ?instance.replyPreview?.toJson(),
  'created_at': instance.createdAt.toIso8601String(),
  'edited_at': ?instance.editedAt?.toIso8601String(),
  'revision': instance.revision,
  'deleted': instance.deleted,
  'attachments': instance.attachments.map((e) => e.toJson()).toList(),
  'mention_user_ids': instance.mentionUserIds.toList(),
};
